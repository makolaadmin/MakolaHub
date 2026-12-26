import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { invoicePhoto, removeDeliveries } from "./receive-helpers";

/**
 * Inventory → Pay run (ADR-134) as the Kitchen manager (`kmanager`, two-step sign-in): two
 * deliveries from one supplier, taken in with no invoice and no total, are paid with one check
 * that covers the older in full and part of the newer; the check waits until someone says who
 * collected it; the invoice of one comes later and is added; the Dashboard says what is still
 * missing. Kitchen staff have no pay run. The spec's supplier and deliveries are removed.
 * `MAKOLA_SHOTS=<folder>` saves pictures.
 */

test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const NAME = `Pay Run Farm ${run}`;
const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const shots = process.env.MAKOLA_SHOTS;
const admin = (path: string) => `${origin("admin")}${path}`;
let page: Page;

const forgetAuthenticator = () =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
const shot = async (name: string) => {
  if (!shots) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/pay-run-${name}.png` });
};
const axe = async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
};

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await forgetAuthenticator();
  // Two deliveries of onions, by name (no stock moves), the first two days ago; no invoice, no total.
  await sql(
    `with s as (insert into public.suppliers (name) values ($1) returning id),
          me as (select id from public.staff_members where username = 'kmanager'),
          d as (insert into public.stock_deliveries (id, division_location_id, supplier_id, received_by, received_at)
                select gen_random_uuid(), $2, s.id, me.id, now() - make_interval(days => n)
                from s, me, (values (2), (0)) v(n) returning id)
     insert into public.stock_delivery_extras (delivery_id, position, name, quantity)
     select d.id, 1, 'Onions, sack', 2 from d`,
    [NAME, OUTLET],
  );
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.setDefaultTimeout(15_000);
});

test.afterAll(async () => {
  await page?.context().close();
  await removeDeliveries(NAME, "keep");
  await forgetAuthenticator();
});

test("the manager pays two invoices with one check, oldest first", async () => {
  await signInStaff(page, "admin", "kmanager", "/pay-run");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/pay-run"));
  await expect(page.getByRole("heading", { level: 1, name: "Pay run" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Pay run" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const card = page.getByRole("region", { name: NAME });
  const rows = card.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(card).toContainText("2 invoices");
  await expect(card).toContainText("2 without a total");
  await expect(card.getByText("Invoice missing")).toHaveCount(2);
  await shot("to-pay");
  await axe();

  const panel = page.getByRole("dialog", { name: `Pay ${NAME}` });
  await expect(async () => {
    await card.getByRole("button", { name: "Pay", exact: true }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(panel.getByRole("combobox", { name: "Paid by" })).toHaveValue("check");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(panel.getByText("Enter its total")).toHaveCount(2);
  const totals = panel.getByRole("textbox", { name: /^Total, / });
  await totals.nth(0).fill("30.00");
  await totals.nth(1).fill("20.00");
  // The amount is what the ticked invoices leave, until it is typed.
  await expect(panel.getByLabel("Amount paid")).toHaveValue("50.00");
  await panel.getByLabel("Amount paid").fill("40.00");
  // The older is paid in full; the newer gets the rest.
  await expect(panel.getByText("Pays $10.00 of it")).toBeVisible();
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(panel.getByText("Enter the check number")).toBeVisible();
  await panel.getByLabel("Check number").fill("1001");
  await shot("pay");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText(`$40.00 paid to ${NAME}. The check waits for pickup.`)).toBeVisible();
  await expect(panel).toHaveCount(0);
  // What is left stays on the run.
  await expect(rows).toHaveCount(2);
  await expect(card).toContainText("$10.00");
});

test("the check waits at the shop until someone says who took it", async () => {
  await page.getByRole("radio", { name: /Checks waiting/ }).click();
  await expect(page).toHaveURL(/tab=checks/);
  const row = page.getByRole("table", { name: "Checks waiting for pickup" }).getByRole("row").filter({ hasText: NAME });
  await expect(row).toContainText("1001");
  await expect(row).toContainText("$40.00");
  await expect(row).toContainText("2 invoices");
  await shot("checks");
  await axe();
  await row.getByRole("button", { name: "Picked up" }).click();
  const panel = page.getByRole("dialog", { name: "Check 1001 picked up" });
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("Say who took it")).toBeVisible();
  await panel.getByLabel("Who took it").fill("Kofi (driver)");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Check 1001 for ${NAME} was picked up.`)).toBeVisible();
  await expect(row).toHaveCount(0);

  // The delivery says where its check went.
  await page.getByRole("radio", { name: /To pay/ }).click();
  await page.getByRole("region", { name: NAME }).getByRole("table").getByRole("row").nth(1).getByRole("button").click();
  const delivery = page.getByRole("dialog", { name: new RegExp(NAME) });
  await expect(delivery.getByText("Picked up by Kofi (driver)")).toBeVisible();
  await expect(delivery.getByText("one payment for 2 invoices")).toBeVisible();
  await expect(delivery.getByText("Invoice missing")).toBeVisible();
  await delivery.getByRole("button", { name: "Close" }).click();
});

test("an invoice that came later is added, and the Dashboard counts what is still missing", async () => {
  await page.getByRole("radio", { name: /Invoice missing/ }).click();
  const rows = page
    .getByRole("table", { name: "Deliveries without an invoice" })
    .getByRole("row")
    .filter({ hasText: NAME });
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("button", { name: "Add invoice" }).click();
  const scanner = page.getByRole("dialog", { name: "Scan invoice" });
  await scanner
    .getByLabel("Invoice file")
    .setInputFiles({ name: "invoice.jpg", mimeType: "image/jpeg", buffer: await invoicePhoto(page, "INV-21") });
  await scanner.getByRole("button", { name: "Use scan" }).click();
  const panel = page.getByRole("dialog", { name: "Add invoice" });
  await expect(panel.getByRole("img", { name: "Page 1" })).toBeVisible();
  await shot("add-invoice");
  await panel.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByText(`The invoice from ${NAME} was added.`)).toBeVisible();
  await expect(rows).toHaveCount(1);

  await page.goto(admin("/"));
  const line = page.getByRole("link", { name: /Invoice missing/ });
  await expect(line).toHaveAttribute("href", "/pay-run?tab=missing");
});

test("Kitchen staff have no pay run", async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff, "admin", "kstaff", "/pay-run");
  await expect(staff.getByRole("heading", { level: 1, name: "Pay run" })).toHaveCount(0);
  await expect(staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Pay run" })).toHaveCount(0);
  await staff.context().close();
});
