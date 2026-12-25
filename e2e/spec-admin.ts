import { expect, type Page } from "@playwright/test";
import { signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * An admin a spec owns (made once, kept), so a spec never touches a seeded account's
 * authenticator. It is made the way the dev seed makes its staff, with the platform_admin
 * role, and signs in with two-step verification enrolled afresh on each run.
 */
export type SpecAdmin = { username: string; authId: string; staffId: string; displayName: string };

export async function ensureSpecAdmin(admin: SpecAdmin): Promise<void> {
  const { username, authId, staffId, displayName } = admin;
  await sql(
    `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
       email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token,
       reauthentication_token)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       $2 || '@staff-login.localtest.me', extensions.crypt('makola-dev-password', extensions.gen_salt('bf', 10)), now(),
       '{"provider":"email","providers":["email"],"account_type":"staff"}', '{}', now(), now(), '', '', '', '', '', '', '', '')
     on conflict (id) do nothing`,
    [authId, staffId],
  );
  await sql(
    `insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
     select gen_random_uuid(), $1::uuid, $1::text,
            jsonb_build_object('sub', $1::text, 'email', $2 || '@staff-login.localtest.me', 'email_verified', true),
            'email', now(), now(), now()
     where not exists (select 1 from auth.identities where user_id = $1::uuid)`,
    [authId, staffId],
  );
  await sql(
    `insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
     values ($1, $2, $3, $4, 'active', false) on conflict (id) do nothing`,
    [staffId, authId, username, displayName],
  );
  await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select $1, r.id from public.roles r
     where r.key = 'platform_admin'
       and not exists (select 1 from public.staff_role_assignments a
                       where a.staff_member_id = $1 and a.role_id = r.id and a.revoked_at is null)`,
    [staffId],
  );
  await sql("delete from auth.mfa_factors where user_id = $1", [authId]);
}

/** Signs the spec's admin in on Admin, enrolling a new authenticator, and lands on `next`. */
export async function signInSpecAdmin(page: Page, admin: SpecAdmin, next = "/"): Promise<void> {
  await signInStaff(page, "admin", admin.username, next);
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(`${origin("admin")}${next}`);
}
