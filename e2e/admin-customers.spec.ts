import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { checkoutFromCart, expectInCart } from "./cart-helpers";

/**
 * Admin → Customers (M3.2, ADR-072). The Kitchen manager (`kmanager`, two-step
 * verification) finds a customer, writes and removes a staff note, and blocks online
 * orders: the storefront's checkout then refuses that email, and unblocking lets it
 * through again. Kitchen staff see the module read-only. Test rows are removed after.
 */

test.describe.configure({ mode: "serial" });

/** Clicks Export and reads the file it gives: its name and its lines. */
async function exported(on: Page) {
  const download = on.waitForEvent("download");
  await on.getByRole("button", { name: "Export as CSV" }).click();
  const file = await download;
  const text = await readFile((await file.path())!, "utf8");
  return {
    name: file.suggestedFilename(),
    lines: text
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n"),
  };
}

const STAMP = Date.now().toString(36);
// Each run its own phone: online orders are limited per phone each hour.
const DIGITS = String(Date.now()).slice(-4);
const EMAIL = `e2e-cust-${STAMP}@example.test`;
const NAME = `Efua Test ${STAMP}`;
let manager: Page;
let customerId: string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  customerId = (
    await sql(
      `insert into public.customers (full_name, email, phone_e164, created_via)
       values ($1, $2, '+1832557${DIGITS}', 'guest_checkout') returning id`,
      [NAME, EMAIL],
    )
  ).rows[0].id;
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
  manager = await browser.newPage();
  await signInStaff(manager, "admin", "kmanager", "/customers");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/customers`);
});

test.afterAll(async () => {
  await manager?.close();
  await sql(
    "delete from public.customer_notes where customer_id in (select id from public.customers where email like 'e2e-cust-%')",
  );
  await sql(
    `delete from public.customers c where c.email like 'e2e-cust-%'
       and not exists (select 1 from public.orders o where o.customer_id = c.id)`,
  );
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
});

test("the manager finds a customer by email and opens them", async () => {
  await expect(manager.getByRole("heading", { name: "Customers", level: 1 })).toBeVisible();
  // Retried and cleared first: text typed before hydration stays in the field and never searches.
  await expect(async () => {
    await manager.getByLabel("Search customers").fill("");
    await manager.getByLabel("Search customers").fill(EMAIL);
    await expect(manager).toHaveURL(/\?q=e2e-cust-/, { timeout: 2_000 });
  }).toPass();
  const table = manager.getByRole("table", { name: "Customers" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText(`(832) 557-${DIGITS}`);
  await expect(table).toContainText("Guest");
  await table.getByRole("link", { name: NAME }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/customers/${customerId}`);
  await expect(manager.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(manager.getByText("No orders yet.")).toBeVisible();
});

test("the Type filter keeps the search and shows only that type", async () => {
  await manager.goto(`${origin("admin")}/customers?q=${encodeURIComponent(EMAIL)}`);
  const table = manager.getByRole("table", { name: "Customers" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await manager.getByLabel("Type").selectOption("account");
  await expect(manager).toHaveURL(/type=account/);
  await expect(manager).toHaveURL(/q=e2e-cust-/);
  await expect(manager.getByText("No customers match")).toBeVisible();
  await manager.getByLabel("Type").selectOption("guest");
  await expect(manager).toHaveURL(/type=guest/);
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText(NAME);
});

test("the manager exports the ticked customers", async () => {
  await manager.goto(`${origin("admin")}/customers?q=${encodeURIComponent(EMAIL)}`);
  await expect(manager.getByRole("table", { name: "Customers" }).getByRole("row")).toHaveCount(2);
  await manager.getByRole("checkbox", { name: "Select all shown" }).check();
  const { name, lines } = await exported(manager);
  expect(name).toMatch(/^customers-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe("Name,Email,Phone,Type,Orders,Last order,Since,Blocked");
  expect(lines[1]).toContain(`${NAME},${EMAIL},`);
  expect(lines[1]).toContain(",Guest,");
  // The audit log keeps who took it, how many rows and the search (ADR-126 §3).
  const audit = await sql(
    `select a.after from public.audit_logs a join public.staff_members s on a.actor_id in (s.id, s.auth_user_id)
     where s.username = 'kmanager' and a.action = 'export.customers' and a.after #>> '{filters,search}' = $1`,
    [EMAIL],
  );
  expect(audit.rows).toHaveLength(1);
  expect(audit.rows[0].after.rows).toBe(1);
});

test("page numbers walk through a long list and keep the search (ADR-072)", async () => {
  const name = `Pages ${STAMP}`;
  await sql(
    `insert into public.customers (full_name, email, created_via)
     select $1 || ' ' || n, 'e2e-cust-' || n || '-' || $2 || '@example.test', 'guest_checkout' from generate_series(1, 120) n`,
    [name, STAMP],
  );
  await manager.goto(`${origin("admin")}/customers?q=${encodeURIComponent(name)}`);
  const list = manager.getByRole("region", { name: "Customer list" });
  const pages = list.getByRole("navigation", { name: "Pages" });
  await expect(list.getByText("1–50 of 120")).toBeVisible();
  await expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute("aria-disabled", "true");

  await pages.getByRole("link", { name: "Page 3" }).click();
  await expect(list.getByText("101–120 of 120")).toBeVisible();
  await expect(manager).toHaveURL(/q=Pages.*&page=3$/);
  await expect(list.locator("tbody tr")).toHaveCount(20);
  await expect(pages.getByRole("link", { name: "Page 3" })).toHaveAttribute("aria-current", "page");
  await expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");

  await pages.getByRole("link", { name: "Previous page" }).click();
  await expect(list.getByText("51–100 of 120")).toBeVisible();

  // An old link past the end shows the last page.
  await manager.goto(`${origin("admin")}/customers?q=${encodeURIComponent(name)}&page=9`);
  await expect(list.getByText("101–120 of 120")).toBeVisible();
});

test("a staff note is shared, signed and removable", async () => {
  await manager.goto(`${origin("admin")}/customers/${customerId}`);
  await manager.getByLabel("Add a note").fill("Allergic to peanuts");
  await manager.getByRole("button", { name: "Add note" }).click();
  const notes = manager.getByRole("region", { name: "Staff notes" });
  await expect(notes.getByText("Allergic to peanuts")).toBeVisible();
  await expect(notes).toContainText("Akosua Manager");
  await expect(manager.getByLabel("Add a note")).toHaveValue("");
  expect(
    (
      await sql(
        "select count(*)::int as n from public.audit_logs where action = 'customer.note_added' and entity_id = $1",
        [customerId],
      )
    ).rows[0].n,
  ).toBe(1);

  await notes.getByRole("button", { name: "Remove note" }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(notes.getByText("No notes yet.")).toBeVisible();
});

test("blocking stops online checkout with that email; unblocking lets it through", async ({ page }) => {
  await manager.goto(`${origin("admin")}/customers/${customerId}`);
  await manager.getByRole("button", { name: "Block online orders" }).click();
  const dialog = manager.getByRole("dialog", { name: "Block online orders?" });
  await expect(dialog.getByRole("button", { name: "Block" })).toBeDisabled();
  await dialog.getByLabel("Reason").fill("Three orders not collected");
  await dialog.getByRole("button", { name: "Block" }).click();
  await expect(manager.getByText("Blocked online")).toBeVisible();
  await expect(manager.getByText("Three orders not collected")).toBeVisible();
  await expect(manager.getByText(/by Akosua Manager/)).toBeVisible();

  // The storefront: a guest checkout with the blocked email is refused, nothing placed.
  await page.goto(`${origin("kitchen")}/#drinks`);
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await checkoutFromCart(page);
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
  await expect(page.getByTestId("cart-button")).toHaveAccessibleName(/\d items?$/);
  await page.getByLabel("First name").fill("Efua");
  await page.getByLabel("Last name").fill("Test");
  await page.getByLabel("Phone").fill(`(832) 557-${DIGITS}`);
  await page.getByLabel("Email").fill(EMAIL.toUpperCase());
  await page.getByRole("button", { name: /^Place Order/ }).click();
  await expect(
    page.getByText("We can't take online orders for these details. Please order at the counter."),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(page).toHaveURL(`${origin(null)}/checkout`);

  // The Blocked filter lists them; unblocking puts them back.
  await manager.goto(`${origin("admin")}/customers?filter=blocked`);
  await expect(manager.getByRole("table", { name: "Customers" }).getByRole("link", { name: NAME })).toBeVisible();
  await manager.goto(`${origin("admin")}/customers/${customerId}`);
  await manager.getByRole("button", { name: "Unblock" }).click();
  await manager.getByRole("dialog").getByRole("button", { name: "Unblock" }).click();
  await expect(manager.getByRole("button", { name: "Block online orders" })).toBeVisible();

  await page.getByRole("button", { name: /^Place Order/ }).click();
  await expect(page).toHaveURL(/\/orders\/MK-\d{6}-\d+\?placed=1$/, { timeout: 20_000 });
});

test("Kitchen staff see customers read-only", async ({ page }) => {
  await signInStaff(page, "admin", "kstaff", "/customers");
  await expect(page.getByRole("heading", { name: "Customers", level: 1 })).toBeVisible();
  await expect(page.getByText("View only")).toBeVisible();
  // Names, emails and phones leave the system only with a manager (ADR-126).
  await expect(page.getByRole("button", { name: "Export as CSV" })).toHaveCount(0);
  // Below manager, a search, not the whole list (owner decision D-9, ADR-145).
  await expect(page.getByText("Type at least 3 letters of a name, email or phone")).toBeVisible();
  await expect(page.getByRole("table", { name: "Customers" })).toHaveCount(0);
  await page.getByLabel("Search customers").fill(NAME);
  await expect(page.getByRole("table", { name: "Customers" }).getByRole("link", { name: NAME })).toBeVisible();
  await page.goto(`${origin("admin")}/customers/${customerId}`);
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Online ordering" })).toContainText("View only.");
  await expect(page.getByRole("button", { name: "Block online orders" })).toHaveCount(0);
  await expect(page.getByLabel("Add a note")).toHaveCount(0);
});

test("the manager corrects a guest's contact; a bad phone is refused (M3.8)", async () => {
  await manager.goto(`${origin("admin")}/customers/${customerId}`);
  await manager.getByRole("button", { name: "Edit contact" }).click();
  const dialog = manager.getByRole("dialog", { name: "Edit contact" });
  await dialog.getByLabel("Phone").fill("12");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Enter a valid phone number.");
  await dialog.getByLabel("Name").fill(`${NAME} Mensah`);
  await dialog.getByLabel("Phone").fill("(713) 555-0142");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(manager.getByRole("heading", { name: `${NAME} Mensah`, level: 1 })).toBeVisible();
  const row = await sql("select full_name, phone_e164, email from public.customers where id = $1", [customerId]);
  expect(row.rows[0]).toEqual({ full_name: `${NAME} Mensah`, phone_e164: "+17135550142", email: EMAIL });
  // The audit names the fields that changed, never their values.
  const audit = await sql(
    "select after from public.audit_logs where action = 'customer.contact_updated' and entity_id = $1",
    [customerId],
  );
  expect(audit.rows.map((r) => r.after)).toEqual([{ fields: ["name", "phone"] }]);
});
