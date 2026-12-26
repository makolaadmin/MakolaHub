import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { receiveItems, removeDeliveries } from "./receive-helpers";

/**
 * Stock and the audit log (M3.7, FR-M-14, FR-M-15, ADR-080). The Kitchen manager, with the
 * authenticator code, makes Chilled Sobolo track stock (sold out at zero): the menu shows it
 * sold out; receiving 12 brings it back; waste and a count follow, and the Adjustments list
 * shows the waste. The admin, with the authenticator code, finds the receipt in the audit
 * log; the manager cannot open the audit log. The item's setting and stock are put back
 * afterwards.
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

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const ITEM = "Chilled Sobolo";
const NOTE = `E2E spill ${Date.now().toString(36)}`;
const SUPPLIER = `Test supplier ${Date.now().toString(36)}`;
let manager: Page;
let restore: (() => Promise<void>) | undefined;
let offeringId = "";
let before: { mode: string; levels: { inventory_location_id: string; variant_id: string; on_hand: string }[] };
const startedAt = new Date().toISOString();

const resetMfa = () =>
  sql(
    `delete from auth.mfa_factors where user_id in
       (select auth_user_id from public.staff_members where username in ('kmanager', 'admin'))`,
  );

/** Enrol the authenticator on the MFA page the sign-in landed on, and verify. */
async function enrol(page: Page) {
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
}

/** The Add button on the menu tile: present while the dish can be sold. */
const addButton = (page: Page) =>
  page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: `Add ${ITEM}` });

async function openMenuDrinks(page: Page) {
  await page.goto(origin("kitchen"));
  // A click after hydration: the category filter answers.
  const drinks = page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" });
  await expect(async () => {
    await drinks.click();
    await expect(drinks).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  restore = await openAllDay([OUTLET]);
  await resetMfa();
  const offering = await sql(
    `select o.id::text, o.inventory_mode::text as mode from public.division_offerings o
     join public.products p on p.id = o.product_id
     join public.division_locations dl on dl.division_id = o.division_id
     where p.name = $1 and dl.id = $2`,
    [ITEM, OUTLET],
  );
  offeringId = offering.rows[0].id;
  const levels = await sql(
    `select l.inventory_location_id::text, l.variant_id::text, l.on_hand::text
     from public.inventory_levels l join public.product_variants v on v.id = l.variant_id
     join public.division_offerings o on o.product_id = v.product_id where o.id = $1`,
    [offeringId],
  );
  before = { mode: offering.rows[0].mode, levels: levels.rows };
  manager = await (await browser.newContext()).newPage();
  await signInStaff(manager, "admin", "kmanager", `/products/${offeringId}`);
  await enrol(manager);
  await expect(manager).toHaveURL(`${origin("admin")}/products/${offeringId}`);
});

test.afterAll(async () => {
  await manager?.context().close();
  await removeDeliveries(SUPPLIER, "keep");
  if (/^[0-9a-f-]{36}$/.test(offeringId)) {
    await sql(`update public.division_offerings set inventory_mode = $2::public.inventory_mode where id = $1`, [
      offeringId,
      before.mode,
    ]);
    // Movements are append-only (a trigger), so this spec's go the way db:clean-test removes
    // test data: in one transaction with triggers off. Both values are checked above.
    if (!Number.isNaN(Date.parse(startedAt))) {
      await sql(`begin;
        set local session_replication_role = replica;
        delete from public.inventory_movements m using public.product_variants v, public.division_offerings o
        where v.id = m.variant_id and o.product_id = v.product_id
          and o.id = '${offeringId}' and m.created_at >= '${startedAt}';
        delete from public.inventory_levels l using public.product_variants v, public.division_offerings o
        where v.id = l.variant_id and o.product_id = v.product_id and o.id = '${offeringId}';
        commit;`);
    }
    for (const level of before.levels) {
      await sql(
        `insert into public.inventory_levels (inventory_location_id, variant_id, on_hand) values ($1, $2, $3)`,
        [level.inventory_location_id, level.variant_id, level.on_hand],
      );
    }
  }
  await restore?.();
  await resetMfa();
});

test("the manager makes a drink track stock, and the menu shows it sold out", async ({ page }) => {
  await manager.getByRole("combobox", { name: "Stock" }).selectOption("tracked");
  await manager.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await sql(`select inventory_mode::text as m from public.division_offerings where id = $1`, [offeringId]))
          .rows[0].m,
    )
    .toBe("tracked");
  // Nothing on hand yet: sold out on the menu.
  await sql(
    `update public.inventory_levels l set on_hand = 0 from public.product_variants v, public.division_offerings o
     where v.id = l.variant_id and o.product_id = v.product_id and o.id = $1`,
    [offeringId],
  );
  await openMenuDrinks(page);
  await expect(page.getByRole("region", { name: "Dishes" })).toContainText(ITEM);
  await expect(addButton(page)).toHaveCount(0);
});

test("receiving 12 puts it back on the menu", async ({ page }) => {
  await manager.goto(`${origin("admin")}/stock`);
  await expect(manager.getByRole("heading", { level: 1, name: "Stock", exact: true })).toBeVisible();
  const row = manager.getByRole("row").filter({ hasText: ITEM });
  await expect(row).toContainText("Sold out");
  await receiveItems(manager, { supplier: SUPPLIER, items: [{ name: ITEM, quantity: "12" }] });
  // Its own panel lists the change.
  const panel = manager.getByRole("dialog", { name: ITEM });
  await expect(row).toContainText("In stock");
  await row.getByRole("button", { name: ITEM }).click();
  await expect(panel.getByRole("region", { name: "Latest changes" })).toContainText("Received+12");
  await manager.keyboard.press("Escape");
  await row.getByRole("checkbox").check();
  const { name, lines } = await exported(manager);
  expect(name).toMatch(/^stock-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(lines[0]).toBe("Item,Size,Division,On hand,Unit,Status,Low at,At zero,Barcode,SKU,Last change");
  expect(lines.find((l) => l.startsWith(`${ITEM},`))).toMatch(/,\d+,each,In stock,/);
  const audit = await sql(
    `select a.after from public.audit_logs a join public.staff_members s on a.actor_id in (s.id, s.auth_user_id)
     where s.username = 'kmanager' and a.action = 'export.stock' and a.occurred_at > now() - interval '1 minute'`,
  );
  expect(audit.rows.map((r) => r.after.rows)).toContain(lines.length - 1);
  await row.getByRole("button", { name: ITEM }).click();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await manager.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);

  await openMenuDrinks(page);
  await expect(addButton(page)).toBeVisible();
});

test("waste needs a reason, a count sets the figure, and Adjustments lists the waste", async () => {
  const panel = manager.getByRole("dialog", { name: ITEM });
  const save = panel.getByRole("button", { name: "Save" });
  const row = manager.getByRole("row").filter({ hasText: ITEM });
  // Choosing another action moves nothing below it.
  const low = panel.getByLabel("Show as low at");
  const at = await low.boundingBox();
  await panel.getByRole("radio", { name: "Waste" }).click();
  await panel.getByLabel("Quantity").fill("13");
  await save.click();
  await expect(panel.getByText("Only 12")).toBeVisible();
  await panel.getByLabel("Quantity").fill("2");
  await save.click();
  await expect(panel.getByText("Say what happened")).toBeVisible();
  expect(await low.boundingBox()).toEqual(at);
  await panel.getByLabel("Reason").fill(NOTE);
  await save.click();
  await expect(manager.getByText(`2 ${ITEM} wasted.`)).toBeVisible();
  await expect(row).toContainText("10");

  // One Save for the count and the low-stock line.
  await row.getByRole("button", { name: ITEM }).click();
  await panel.getByRole("radio", { name: "Count" }).click();
  await panel.getByLabel("On the shelf").fill("9");
  await low.fill("9");
  await save.click();
  await expect(manager.getByText(`${ITEM} counted: 9.`)).toBeVisible();
  await expect(row).toContainText("Low");
  await expect(row).toContainText("9");

  // The low-stock line alone, without a quantity.
  await row.getByRole("button", { name: ITEM }).click();
  await low.fill("");
  await save.click();
  await expect(manager.getByText(`${ITEM} was saved.`)).toBeVisible();
  await expect(row).toContainText("In stock");

  await manager.getByRole("button", { name: "History" }).click();
  await manager.getByRole("combobox", { name: "Kind of change" }).selectOption("adjustments");
  await expect(manager).toHaveURL(/history=adjustments/);
  await expect(manager.getByRole("row").filter({ hasText: NOTE })).toContainText("−2");
});

test("the audit log is the admin's: it shows the receipt; the manager cannot open it", async ({ browser }) => {
  await manager.goto(`${origin("admin")}/audit`);
  await expect(manager.getByRole("heading", { level: 1, name: "Audit log" })).toHaveCount(0);

  const admin = await (await browser.newContext()).newPage();
  await signInStaff(admin, "admin", "admin", "/audit");
  await enrol(admin);
  await expect(admin.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
  await admin.getByRole("combobox", { name: "Area" }).selectOption("inventory");
  await expect(admin).toHaveURL(/area=inventory/);
  const received = admin.getByRole("row").filter({ hasText: "Delivery received" }).first();
  await expect(received).toBeVisible();
  await received.getByRole("button", { name: "Delivery received" }).click();
  await expect(admin.getByRole("dialog", { name: "Delivery received" })).toContainText(SUPPLIER);

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await admin.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: admin }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
  await admin.context().close();
});
