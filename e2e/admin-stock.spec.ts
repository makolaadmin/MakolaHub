import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Stock and the audit log (M3.7, FR-M-14, FR-M-15, ADR-080). The Kitchen manager, with the
 * authenticator code, makes Chilled Sobolo track stock (sold out at zero): the menu shows it
 * sold out; receiving 12 brings it back; waste and a count follow, and the Adjustments list
 * shows the waste. The admin, with the authenticator code, finds the receipt in the audit
 * log; the manager cannot open the audit log. The item's setting and stock are put back
 * afterwards.
 */

test.describe.configure({ mode: "serial" });

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const ITEM = "Chilled Sobolo";
const NOTE = `E2E spill ${Date.now().toString(36)}`;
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
  await signInStaff(manager, "admin", "kmanager", `/kitchen/products/${offeringId}`);
  await enrol(manager);
  await expect(manager).toHaveURL(`${origin("admin")}/kitchen/products/${offeringId}`);
});

test.afterAll(async () => {
  await manager?.context().close();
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
  await manager.goto(`${origin("admin")}/kitchen/stock`);
  await expect(manager.getByRole("heading", { level: 1, name: "Stock levels" })).toBeVisible();
  const row = manager.getByRole("row").filter({ hasText: ITEM });
  await expect(row).toContainText("Sold out");
  await row.getByRole("button", { name: ITEM }).click();
  const panel = manager.getByRole("dialog", { name: ITEM });
  await panel.getByLabel("Quantity received").fill("12");
  await panel.getByLabel("Cost of one").fill("1.25");
  await panel.getByRole("button", { name: "Receive", exact: true }).last().click();
  await expect(manager.getByText(`12 ${ITEM} received.`)).toBeVisible();
  await expect(row).toContainText("In stock");
  await expect(panel.getByText("Received").first()).toBeVisible();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await manager.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);

  await openMenuDrinks(page);
  await expect(addButton(page)).toBeVisible();
});

test("waste needs a reason, a count sets the figure, and Adjustments lists the waste", async () => {
  const panel = manager.getByRole("dialog", { name: ITEM });
  await panel.getByRole("radio", { name: "Adjust" }).click();
  await panel.getByLabel("How many to take away").fill("2");
  await panel.getByRole("button", { name: "Save adjustment" }).click();
  await expect(panel.getByText("Give a reason, for example Broken bottle.")).toBeVisible();
  await panel.getByLabel("Reason").fill(NOTE);
  await panel.getByRole("button", { name: "Save adjustment" }).click();
  await expect(manager.getByText(`${ITEM}: −2 saved.`)).toBeVisible();

  await panel.getByRole("radio", { name: "Count" }).click();
  await panel.getByLabel("Counted on the shelf").fill("9");
  await expect(panel.getByText("1 fewer than on hand.")).toBeVisible();
  await panel.getByRole("button", { name: "Save count" }).click();
  await expect(manager.getByText(`${ITEM} counted: 9.`)).toBeVisible();
  await expect(manager.getByRole("row").filter({ hasText: ITEM })).toContainText("9");
  await panel.getByRole("button", { name: "Cancel" }).click();

  await manager.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Stock history" }).click();
  await manager.getByRole("navigation", { name: "Kind of change" }).getByRole("link", { name: "Adjustments" }).click();
  await expect(manager).toHaveURL(/show=adjustments/);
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
  const received = admin.getByRole("row").filter({ hasText: "Stock received" }).first();
  await expect(received).toBeVisible();
  await received.getByRole("button", { name: "Stock received" }).click();
  const panel = admin.getByRole("dialog", { name: "Stock received" });
  await expect(panel.getByRole("region", { name: "What changed" })).toContainText("On hand");

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await admin.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: admin }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
  await admin.context().close();
});
