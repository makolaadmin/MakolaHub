import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Admin → Staff (M3.3, ADR-073). The admin invites a cashier and gets a temporary
 * password once; the cashier must choose their own password before anything else.
 * A reset signs them out; suspend, reactivate and deactivate follow. A Kitchen
 * manager sees the list read-only. Test staff are removed after.
 */

test.describe.configure({ mode: "serial" });

const STAMP = Date.now().toString(36);
const USERNAME = `e2e-staff-${STAMP}`;
const NAME = `Kojo Test ${STAMP}`;
const OWN_PASSWORD = `tilltime-${STAMP}`;
let admin: Page;
let cashier: BrowserContext;
let staffId: string;
let temporary: string;

const clearFactors = (username: string) =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = $1)",
    [username],
  );

/** Signs a two-step account in on Admin, enrolling a fresh authenticator. */
async function signInWithTotp(browser: Browser, username: string, next: string): Promise<Page> {
  await clearFactors(username);
  const page = await browser.newPage();
  await signInStaff(page, "admin", username, next);
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(`${origin("admin")}${next}`);
  return page;
}

/** Signs the cashier in on POS from a clean browser and waits for the outcome. */
async function cashierSignIn(password: string, outcome: "in" | "refused" = "in"): Promise<Page> {
  await cashier.clearCookies();
  const page = await cashier.newPage();
  await page.goto(`${origin("pos")}/sign-in`);
  await page.getByLabel("Username").fill(USERNAME);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (outcome === "in") await expect(page).not.toHaveURL(/\/sign-in/);
  // Suspended and deactivated accounts get the same answer as a wrong password.
  else await expect(page.getByText("The username or password is incorrect.")).toBeVisible();
  return page;
}

/** Signed in on POS: an unpaired browser is not a till, so the register says so. */
async function expectSignedInOnPos(page: Page) {
  await page.goto(`${origin("pos")}/`);
  await expect(page).not.toHaveURL(/\/sign-in/);
  await expect(page.getByRole("heading", { name: "This device is not a till" })).toBeVisible();
}

async function choosePassword(page: Page) {
  await expect(page).toHaveURL(/\/change-password/);
  await expect(page.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await page.locator("input[name=password]").fill(OWN_PASSWORD);
  await page.locator("input[name=confirm]").fill(OWN_PASSWORD);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).not.toHaveURL(/\/(change-password|sign-in)/);
}

async function confirm(name: string) {
  await admin.getByRole("button", { name, exact: true }).first().click();
  const button = admin.getByRole("dialog").getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveCount(0);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  admin = await signInWithTotp(browser, "admin", "/staff");
  cashier = await browser.newContext();
});

test.afterAll(async () => {
  await admin?.close();
  await cashier?.close();
  await clearFactors("admin");
  await clearFactors("kmanager");
  const ids = "(select id from public.staff_members where username like 'e2e-staff-%')";
  await sql(`delete from public.staff_permission_grants where staff_member_id in ${ids}`);
  await sql(`delete from public.staff_role_assignments where staff_member_id in ${ids}`);
  await sql(`delete from private.staff_session_families where staff_member_id in ${ids}`);
  await sql(
    `with gone as (delete from public.staff_members where username like 'e2e-staff-%' returning auth_user_id)
     delete from auth.users where id in (select auth_user_id from gone)`,
  );
});

test("the admin invites a cashier and sees the temporary password once", async () => {
  await expect(admin.getByRole("heading", { name: "Staff", level: 1 })).toBeVisible();
  await expect(admin.getByRole("table", { name: "Staff" })).toContainText("kmanager");
  await admin.getByRole("button", { name: "Invite staff" }).click();
  const dialog = admin.getByRole("dialog", { name: "Invite staff" });
  await dialog.getByLabel("Name", { exact: true }).fill(NAME);
  await dialog.getByLabel("Username").fill(USERNAME);
  await dialog.getByLabel("Role").selectOption({ label: "Cashier" });
  await dialog.getByLabel("Division").selectOption({ label: "Makola Kitchen" });
  await dialog.getByRole("button", { name: "Invite" }).click();

  const shown = admin.getByRole("dialog", { name: `Give ${NAME} this password` });
  temporary = (await shown.getByTestId("temporary-password").textContent())!.trim();
  expect(temporary).toMatch(/^\S{4}-\S{4}-\S{4}$/);
  await shown.getByRole("button", { name: "Done" }).click();

  await expect(admin).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
  staffId = admin.url().split("/").pop()!;
  await expect(admin.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(admin.getByText("Invited", { exact: true })).toBeVisible();
  await expect(admin.getByRole("region", { name: "Roles" })).toContainText("Cashier");
  await expect(admin.getByRole("region", { name: "Roles" })).toContainText("Kitchen");
  // A staff sign-in account is never a customer (0048).
  const customers = await sql(
    `select count(*)::int as n from public.customers c
     where c.email like $1 or c.auth_user_id = (select auth_user_id from public.staff_members where id = $2)`,
    [`${staffId}@%`, staffId],
  );
  expect(customers.rows[0].n).toBe(0);
});

test("the cashier must choose their own password before anything else", async () => {
  const page = await cashierSignIn(temporary);
  await choosePassword(page);
  await expectSignedInOnPos(page);
  await page.close();

  await admin.reload();
  await expect(admin.getByText("Active", { exact: true }).first()).toBeVisible();
  const status = await sql("select status, must_change_password from public.staff_members where id = $1", [staffId]);
  expect(status.rows[0]).toEqual({ status: "active", must_change_password: false });
});

test("a password reset signs the cashier out and asks for a new password", async () => {
  const page = await cashierSignIn(OWN_PASSWORD);
  await expectSignedInOnPos(page);

  await confirm("Reset password");
  const shown = admin.getByRole("dialog", { name: `Give ${NAME} this password` });
  temporary = (await shown.getByTestId("temporary-password").textContent())!.trim();
  await shown.getByRole("button", { name: "Done" }).click();
  await expect(admin.getByText("Chooses a new password at next sign-in")).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.close();
  const again = await cashierSignIn(temporary);
  await choosePassword(again);
  await again.close();
});

test("suspend, reactivate and deactivate", async () => {
  await admin.reload();
  await confirm("Suspend");
  await expect(admin.getByText("Suspended", { exact: true }).first()).toBeVisible();
  await (await cashierSignIn(OWN_PASSWORD, "refused")).close();

  await confirm("Reactivate");
  await expect(admin.getByText("Active", { exact: true }).first()).toBeVisible();
  await (await cashierSignIn(OWN_PASSWORD)).close();

  await confirm("Deactivate");
  await expect(admin.getByText("Deactivated", { exact: true }).first()).toBeVisible();
  await expect(admin.getByText("No roles: deactivating ended them.")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Reset password" })).toHaveCount(0);
  await (await cashierSignIn(OWN_PASSWORD, "refused")).close();
});

test("the admin cannot change their own access", async () => {
  const me = await sql("select id from public.staff_members where username = 'admin'");
  await admin.goto(`${origin("admin")}/staff/${me.rows[0].id}`);
  await expect(admin.getByText("This is you. Another admin changes your access.")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Suspend" })).toHaveCount(0);
});

test("a Kitchen manager sees the staff list read-only", async ({ browser }) => {
  test.setTimeout(60_000);
  const manager = await signInWithTotp(browser, "kmanager", "/staff");
  await expect(manager.getByText("View only")).toBeVisible();
  await expect(manager.getByRole("button", { name: "Invite staff" })).toHaveCount(0);
  const table = manager.getByRole("table", { name: "Staff" });
  await expect(table).toContainText("Kwame Kitchen");
  await expect(table).not.toContainText("Yaw Store");
  await table.getByRole("link", { name: "Kwame Kitchen" }).click();
  await expect(manager.getByText("View only. The admin manages staff.")).toBeVisible();
  await expect(manager.getByRole("button", { name: "Add role" })).toHaveCount(0);
  await manager.close();
});
