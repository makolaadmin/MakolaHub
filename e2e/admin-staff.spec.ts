import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Admin → Staff (M3.3, ADR-073). The admin invites a cashier and gets a temporary
 * password once; the cashier must choose their own password before anything else.
 * A reset signs them out; suspend, reactivate and deactivate follow. A Kitchen
 * manager sees the list read-only. The admin resets a manager's two-step sign-in
 * (migration 0061): the manager is signed out and sets up an authenticator again.
 * The admin keeps names, contact, work and personal details; managers never see the
 * personal ones (ADR-086).
 * An extra permission brings the screen it needs, and the admin makes roles (ADR-082).
 * Test staff and roles are removed after.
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
  await page.getByRole("textbox", { name: "Password" }).fill(password);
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

/** Axe (WCAG 2.2 A/AA) on the page as it is; a11y.spec.ts cannot open the two-step pages. */
async function expectAccessible(page: Page) {
  // Legacy mode: these pages come from browser.newPage(), whose context takes no second page.
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Signs in with a password of the test's own on either staff app. */
async function signInWith(page: Page, app: "admin" | "pos", username: string, password: string) {
  await page.goto(`${origin(app)}/sign-in`);
  await page.getByLabel("Username").fill(username);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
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
  await sql("delete from public.roles where not is_system and name like 'E2E role %'");
});

test("the admin invites a cashier and sees the temporary password once", async () => {
  await expect(admin.getByRole("heading", { name: "Staff", level: 1 })).toBeVisible();
  await expect(admin.getByRole("table", { name: "Staff" })).toContainText("kmanager");
  await admin.getByRole("button", { name: "Invite staff" }).click();
  const dialog = admin.getByRole("dialog", { name: "Invite staff" });
  await dialog.getByLabel("First name").fill("Kojo");
  await dialog.getByLabel("Last name").fill(`Test ${STAMP}`);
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

test("someone who works in both divisions is invited once", async () => {
  const username = `e2e-staff-both-${STAMP}`;
  await admin.goto(`${origin("admin")}/staff`);
  const dialog = admin.getByRole("dialog", { name: "Invite staff" });
  await expect(async () => {
    await admin.getByRole("button", { name: "Invite staff" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByLabel("First name").fill("Both");
  await dialog.getByLabel("Last name").fill("Test");
  await dialog.getByLabel("Email").fill("both@example.test");
  await dialog.getByLabel("Username").fill(username);
  await dialog.getByLabel("Role").selectOption({ label: "Cashier" });
  // No division is chosen for them, so a wrong one cannot slip through.
  await expect(dialog.getByLabel("Division").locator("option:checked")).toHaveText("Choose a division");
  await expect(dialog.getByRole("button", { name: "Invite" })).toBeDisabled();
  await dialog.getByLabel("Division").selectOption({ label: "Both divisions" });
  await dialog.getByRole("button", { name: "Invite" }).click();
  await admin
    .getByRole("dialog", { name: "Give Both Test this password" })
    .getByRole("button", { name: "Done" })
    .click();
  await expect(admin.getByRole("heading", { name: "Both Test", level: 1 })).toBeVisible();
  const { rows } = await sql(
    `select r.key, d.code from public.staff_role_assignments a
     join public.staff_members s on s.id = a.staff_member_id join public.roles r on r.id = a.role_id
     left join public.divisions d on d.id = a.division_id
     where s.username = $1 and a.revoked_at is null order by d.code`,
    [username],
  );
  expect(rows).toEqual([
    { key: "cashier", code: "kitchen" },
    { key: "cashier", code: "store" },
  ]);
  await admin.goto(`${origin("admin")}/staff/${staffId}`);
});

test("the admin keeps an employee's details; the log names them without the values (ADR-086)", async () => {
  const username = `e2e-staff-both-${STAMP}`;
  const { rows } = await sql("select id::text from public.staff_members where username = $1", [username]);
  await admin.goto(`${origin("admin")}/staff/${rows[0].id}`);
  const details = admin.getByRole("region", { name: "Details" });
  await expect(details).toContainText("both@example.test");
  const panel = admin.getByRole("dialog", { name: "Edit details" });
  await expect(async () => {
    await details.getByRole("button", { name: "Edit details" }).click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByLabel("Phone", { exact: true }).fill("call me");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("Check the phone number.")).toBeVisible();
  await panel.getByLabel("Phone", { exact: true }).fill("(713) 555-0100");
  await panel.getByLabel("Last name").fill("Tested");
  await panel.getByLabel("Job title").fill("Baker");
  await panel.getByLabel("Employment").selectOption({ label: "Part-time" });
  await panel.getByLabel("Start date").fill("1/5/2026");
  await panel.getByLabel("Contact name").fill("Efua Test");
  await panel.getByLabel("Private notes").fill("Nut allergy");
  await expectAccessible(admin);
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel).toHaveCount(0);

  await expect(admin.getByRole("heading", { name: "Both Tested", level: 1 })).toBeVisible();
  await expect(details).toContainText("(713) 555-0100");
  await expect(details).toContainText("Part-time");
  await expect(details).toContainText("Jan 5, 2026");
  const personal = admin.getByRole("region", { name: "Personal" });
  await expect(personal).toContainText("Efua Test");
  await expect(personal).toContainText("Nut allergy");
  const log = await sql(
    "select after::text as after from public.audit_logs where action = 'staff.details_changed' and entity_id = $1",
    [rows[0].id],
  );
  expect(log.rows).toHaveLength(1);
  expect(log.rows[0].after).toContain("notes");
  expect(log.rows[0].after).not.toContain("allergy");
  await admin.goto(`${origin("admin")}/staff/${staffId}`);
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

test("an extra permission brings its screen, and takes it away again (ADR-082)", async () => {
  test.setTimeout(60_000);
  await admin.goto(`${origin("admin")}/staff/${staffId}`);
  const access = admin.getByRole("region", { name: "What they can do" });
  // One role gives everything, so no line names it.
  await expect(access.getByRole("listitem").filter({ hasText: "Take orders" }).first()).not.toContainText("Cashier");
  await expect(access).not.toContainText("Refund payments");
  await access.getByRole("button", { name: /^Show all \d+$/ }).click();
  await expect(access).toContainText("Refund payments");
  await expectAccessible(admin);

  await admin.getByRole("button", { name: "Add permission" }).click();
  const dialog = admin.getByRole("dialog", { name: "Add a permission" });
  // The admin's own permissions are never offered.
  await expect(dialog.getByRole("option", { name: "Manage staff and roles" })).toHaveCount(0);
  await dialog.getByLabel("Permission").selectOption({ label: "Receive stock" });
  await expect(dialog.getByRole("status")).toHaveText("Also gives: Open Admin, See stock");
  await dialog.getByLabel("Reason").fill("Takes in deliveries");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const extras = admin.getByRole("region", { name: "Extra permissions" });
  await expect(extras).toContainText("With Open Admin, See stock");
  // Two sources now, so each line names its own.
  await expect(access.getByRole("listitem").filter({ hasText: "Take orders" }).first()).toContainText("Cashier");

  // The cashier opens Admin and sees the stock pages, not the rest.
  await cashier.clearCookies();
  const page = await cashier.newPage();
  await signInWith(page, "admin", USERNAME, OWN_PASSWORD);
  await page.goto(`${origin("admin")}/stock`);
  await expect(page.getByRole("heading", { name: "Stock", exact: true, level: 1 })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Admin" });
  await expect(page.getByRole("button", { name: "Receive items" })).toBeVisible();
  await expect(menu.getByText("Catalogue")).toHaveCount(0);
  await expect(menu.getByText("Administration")).toHaveCount(0);
  const refused = page.getByRole("heading", { name: "You do not have access to this workspace" });
  await page.goto(`${origin("admin")}/products`);
  await expect(refused).toBeVisible();

  await extras.getByRole("button", { name: "Remove Receive stock" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(extras).toContainText("None.");
  await page.goto(`${origin("admin")}/stock`);
  await expect(refused).toBeVisible();
  await page.close();
});

test("the admin makes a role, gives it, changes it and deletes it (ADR-082)", async () => {
  test.setTimeout(60_000);
  const role = `E2E role ${STAMP}`;
  await admin.goto(`${origin("admin")}/roles`);
  await expect(admin.getByRole("heading", { name: "Roles and permissions", level: 1 })).toBeVisible();

  // A ready-made role is read-only; a copy starts from its ticks.
  await expectAccessible(admin);
  await admin.getByRole("link", { name: "Cashier", exact: true }).click();
  await expect(admin.getByRole("heading", { name: "Cashier", level: 1 })).toBeVisible();
  await expect(admin.getByRole("checkbox")).toHaveCount(0);
  await expectAccessible(admin);
  await admin.getByRole("button", { name: "Copy role" }).click();
  await expect(admin.getByRole("heading", { name: "Copy of Cashier", level: 1 })).toBeVisible();
  await expect(admin.getByRole("checkbox", { name: "Take payment" })).toBeChecked();
  await expectAccessible(admin);

  // Ticking brings what it needs; unticking drops what needed it.
  const receive = admin.getByRole("checkbox", { name: "Receive stock" });
  const stock = admin.getByRole("checkbox", { name: "See stock" });
  const openAdmin = admin.getByRole("checkbox", { name: "Open Admin" });
  await expect(openAdmin).not.toBeChecked();
  await receive.check();
  await expect(stock).toBeChecked();
  await expect(openAdmin).toBeChecked();
  await stock.uncheck();
  await expect(receive).not.toBeChecked();
  await receive.check();
  await admin.getByLabel("Name", { exact: true }).fill(role);
  await admin.getByRole("button", { name: "Create role" }).click();
  await expect(admin.getByRole("heading", { name: role, level: 1 })).toBeVisible();
  await expect(admin.getByText("Nobody yet.")).toBeVisible();
  const roleUrl = admin.url();

  await admin.goto(`${origin("admin")}/staff/${staffId}`);
  const roles = admin.getByRole("region", { name: "Roles", exact: true });
  await roles.getByLabel("Role").selectOption({ label: role });
  await roles.getByRole("button", { name: "Add role" }).click();
  await expect(roles.getByRole("listitem").filter({ hasText: role })).toBeVisible();
  const access = admin.getByRole("region", { name: "What they can do" });
  await expect(access).toContainText("Receive stock");

  // A change to the role counts at once for the people who have it.
  await admin.goto(roleUrl);
  await expect(admin.getByRole("link", { name: NAME })).toBeVisible();
  await expect(admin.getByRole("button", { name: "Delete" })).toBeDisabled();
  await openAdmin.uncheck();
  // Save is disabled while it saves, too: wait for the server's answer before leaving the page.
  const saved = admin.waitForResponse(
    (r) => r.request().method() === "POST" && r.request().headers()["next-action"] !== undefined,
  );
  await admin.getByRole("button", { name: "Save", exact: true }).click();
  await saved;
  await expect(admin.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await admin.goto(`${origin("admin")}/staff/${staffId}`);
  await expect(access).toContainText("Take orders");
  await expect(access).not.toContainText("Receive stock");

  await roles.getByRole("button", { name: `Remove ${role}` }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(roles.getByRole("listitem").filter({ hasText: role })).toHaveCount(0);
  await admin.goto(roleUrl);
  await admin.getByRole("button", { name: "Delete" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(admin).toHaveURL(`${origin("admin")}/roles`);
  await expect(admin.getByRole("table", { name: "Roles" })).not.toContainText(role);
  await admin.goto(`${origin("admin")}/staff/${staffId}`);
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
  await expect(admin.getByText("No roles.", { exact: true })).toBeVisible();
  await expect(admin.getByText("They left. Their history is kept.")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Reset password" })).toHaveCount(0);
  await (await cashierSignIn(OWN_PASSWORD, "refused")).close();
});

test("the admin cannot change their own access", async () => {
  const me = await sql("select id from public.staff_members where username = 'admin'");
  await admin.goto(`${origin("admin")}/staff/${me.rows[0].id}`);
  await expect(admin.getByText("Another admin changes your access.")).toBeVisible();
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
  await expect(manager.getByRole("region", { name: "Access" })).toContainText("View only.");
  await expect(manager.getByRole("button", { name: "Add role" })).toHaveCount(0);
  // Contact and work details of their own staff, never the personal ones (ADR-086).
  await manager.goto(`${origin("admin")}/staff`);
  await table.getByRole("link", { name: "Both Tested" }).click();
  await expect(manager.getByRole("region", { name: "Details" })).toContainText("(713) 555-0100");
  await expect(manager.getByRole("button", { name: "Edit details" })).toHaveCount(0);
  await expect(manager.getByRole("region", { name: "Personal" })).toHaveCount(0);
  expect(await manager.content()).not.toContain("Nut allergy");
  await manager.close();
});

test("the admin resets a manager's two-step sign-in; the manager sets up an authenticator again", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const manager = await signInWithTotp(browser, "kmanager", "/staff");
  const member = await sql("select id::text, auth_user_id::text from public.staff_members where username = 'kmanager'");
  const { id, auth_user_id: authUserId } = member.rows[0] as { id: string; auth_user_id: string };
  const factors = async () =>
    (await sql("select count(*)::int as n from auth.mfa_factors where user_id = $1", [authUserId])).rows[0].n as number;
  expect(await factors()).toBe(1);
  // This run's audit entry only (the database's clock).
  const started = (await sql("select now() as t")).rows[0].t as Date;

  await admin.goto(`${origin("admin")}/staff/${id}`);
  await expect(admin.getByText("Two-step sign-in set up")).toBeVisible();
  await confirm("Reset two-step sign-in");
  await expect(admin.getByText("Sets up two-step sign-in at next sign-in")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Reset two-step sign-in" })).toHaveCount(0);
  // The password reset stays; nothing asks the manager for a new password.
  await expect(admin.getByRole("button", { name: "Reset password" })).toBeVisible();
  await expect(admin.getByText("Chooses a new password at next sign-in")).toHaveCount(0);
  expect(await factors()).toBe(0);
  expect(
    (
      await sql(
        `select count(*)::int as n from public.audit_logs
         where action = 'staff.mfa_reset' and entity_id = $1 and occurred_at >= $2`,
        [id, started],
      )
    ).rows[0].n,
  ).toBe(1);

  // Signed out everywhere; the same password, then authenticator set-up (not a code prompt).
  await manager.reload();
  await expect(manager).toHaveURL(/\/sign-in/);
  await signInStaff(manager, "admin", "kmanager", "/staff");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/staff`);
  expect(await factors()).toBe(1);
  await manager.close();
});
