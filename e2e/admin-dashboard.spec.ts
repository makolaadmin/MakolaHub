import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * The Admin Dashboard (ADR-125). An admin of the spec's own (`e2e-dashboard`, made once and
 * kept) enrols two-step sign-in, so no seeded account's authenticator is touched. The spec
 * only reads: it places no order and changes no setting. Each figure must agree with the page
 * it opens (Sales today, This week and This month with Reports' net sales), and
 * Kitchen staff see their own division's orders and no money.
 */

test.describe.configure({ mode: "serial" });

const USER = "e2e-dashboard";
const AUTH_ID = "00000000-0000-4000-8000-0000000dda01";
const STAFF_ID = "00000000-0000-4000-8000-0000000ddb01";
const admin = (p: string) => `${origin("admin")}${p}`;
const MONEY = /\$[\d,]+\.\d{2}/;

let page: Page;

/** The admin of this spec, made the way the dev seed makes its staff. */
async function ensureAdmin() {
  await sql(
    `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
       email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token,
       reauthentication_token)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       $2 || '@staff-login.localtest.me', extensions.crypt('makola-dev-password', extensions.gen_salt('bf', 10)), now(),
       '{"provider":"email","providers":["email"],"account_type":"staff"}', '{}', now(), now(), '', '', '', '', '', '', '', '')
     on conflict (id) do nothing`,
    [AUTH_ID, STAFF_ID],
  );
  await sql(
    `insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
     select gen_random_uuid(), $1::uuid, $1::text,
            jsonb_build_object('sub', $1::text, 'email', $2 || '@staff-login.localtest.me', 'email_verified', true),
            'email', now(), now(), now()
     where not exists (select 1 from auth.identities where user_id = $1::uuid)`,
    [AUTH_ID, STAFF_ID],
  );
  await sql(
    `insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
     values ($1, $2, $3, 'Dashboard Tester', 'active', false) on conflict (id) do nothing`,
    [STAFF_ID, AUTH_ID, USER],
  );
  await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select $1, r.id from public.roles r
     where r.key = 'platform_admin'
       and not exists (select 1 from public.staff_role_assignments a
                       where a.staff_member_id = $1 and a.role_id = r.id and a.revoked_at is null)`,
    [STAFF_ID],
  );
  await sql("delete from auth.mfa_factors where user_id = $1", [AUTH_ID]);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureAdmin();
  page = await browser.newPage();
  await signInStaff(page, "admin", USER, "/");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/"));
});

test.afterAll(async () => {
  await page.close();
});

test("the admin's Dashboard: a greeting, the shops, today's figures, and the rest", async () => {
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), Dashboard$/ })).toBeVisible();
  // No product search in the top bar (owner, 2026-12-24).
  await expect(page.getByRole("banner").getByRole("searchbox")).toHaveCount(0);
  const rail = page.getByRole("navigation", { name: "Admin" });
  // Built: no "Soon" beside it any more, and it is the current page.
  await expect(rail.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  const shops = page.getByRole("list", { name: "The shops now" });
  await expect(shops.getByText("Kitchen", { exact: true })).toBeVisible();
  await expect(shops.getByText("Store", { exact: true })).toBeVisible();
  const today = page.getByRole("navigation", { name: "Today" });
  for (const card of ["Sales today", "Orders today", "This week", "This month"]) {
    await expect(today.getByRole("link", { name: new RegExp(`^${card}`) })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Last 14 days" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Best sellers" })).toBeVisible();
  // Nothing wider than the window, on a computer or a phone.
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
});

/** A money card shows what Reports shows as net sales for the same days, and opens it there. */
for (const [label, address] of [
  ["Sales today", /\/reports\?range=today$/],
  ["This week", /\/reports\?range=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/],
  ["This month", /\/reports\?range=month$/],
] as const) {
  test(`${label} is Reports' net sales for the same days, and opens it`, async () => {
    await page.goto(admin("/"));
    const card = page.getByRole("navigation", { name: "Today" }).getByRole("link", { name: new RegExp(`^${label}`) });
    const shown = (await card.textContent())!.match(MONEY)![0];
    await card.click();
    await expect(page).toHaveURL(address);
    const figures = page.getByRole("region", { name: "Key figures" });
    await expect(figures.locator("div", { hasText: /^Net sales/ }).first()).toContainText(shown);
  });
}

test("Kitchen staff see their division's orders and no money", async ({ browser }) => {
  const staff = await browser.newPage();
  // Kitchen staff land on Products; the Dashboard is one click away.
  await signInStaff(staff, "admin", "kstaff");
  await expect(staff).toHaveURL(/\/products/);
  await staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(staff).toHaveURL(admin("/"));
  await expect(staff.getByRole("heading", { name: /^Good (morning|afternoon|evening), Kwame$/ })).toBeVisible();
  const shops = staff.getByRole("list", { name: "The shops now" });
  await expect(shops.getByText("Kitchen", { exact: true })).toBeVisible();
  await expect(shops.getByText("Store", { exact: true })).toHaveCount(0);
  const today = staff.getByRole("navigation", { name: "Today" });
  await expect(today.getByRole("link", { name: /^Orders today/ })).toBeVisible();
  // No reports.view: no sales, no chart, no best sellers.
  await expect(staff.getByText("Sales today")).toHaveCount(0);
  await expect(staff.getByRole("heading", { name: "Last 14 days" })).toHaveCount(0);
  await expect(staff.getByRole("heading", { name: "Best sellers" })).toHaveCount(0);
  // An attention row, when there is one, opens its page.
  const rows = staff.getByRole("region", { name: "Needs attention" }).getByRole("link");
  if ((await rows.count()) > 0) {
    const href = await rows.first().getAttribute("href");
    await rows.first().click();
    await expect(staff).toHaveURL(admin(href!));
  }
  await staff.close();
});
