import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * The Store's spreadsheet import (M5.7, ADR-098) as the Store manager (`smanager`, two-step
 * sign-in: prices need it). From Products → Import, a side panel: a chosen file is checked at
 * once, and one with a problem imports nothing; once fixed, each product is new or skipped
 * (Bottled Water is already in the Store) and the category it adds is named; Import adds the products as
 * drafts with their packs, prices, barcodes, category and stock (tracked, as every Store
 * product). The run's products and category are archived afterwards; its barcodes are new
 * each run.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
const digits = String(Date.now()).slice(-10);
const category = `e2e Imports ${stamp}`;
const chips = `e2e Chips ${stamp}`;
const flour = `e2e Flour ${stamp}`;
const barcode = (n: number) => `${digits}0${n}`;
let context: BrowserContext;
let manager: Page;

const csv = (rows: string[]) => ({
  name: "store-products.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(["Name,Pack,Price,Barcode,Category,Stock", ...rows].join("\r\n")),
});
const good = [
  `${chips},Small,2.49,${barcode(1)},${category},12`,
  `${chips},Large,4.99,${barcode(2)},${category},6`,
  `${flour},,5.25,,${category},`,
  "Bottled Water,,1.00,,,",
];

/** `MAKOLA_SHOTS=<folder>` keeps a picture of each step, to look at the design. */
const shot = async (name: string) => {
  if (process.env.MAKOLA_SHOTS) {
    await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/${name}.png` });
  }
};

async function forgetAuthenticator() {
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'smanager')",
  );
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await forgetAuthenticator();
  context = await browser.newContext();
  manager = await context.newPage();
  await signInStaff(manager, "admin", "smanager", "/products?show=store");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(/\/products/);
});

test.afterAll(async () => {
  await context?.close();
  await sql(
    `update public.division_offerings o set status = 'archived', archived_at = now()
     from public.products p where p.id = o.product_id and p.name = any($1) and o.status <> 'archived'`,
    [[chips, flour]],
  );
  await sql("update public.categories set archived_at = now() where name = $1 and archived_at is null", [category]);
  await forgetAuthenticator();
});

test("a Store manager imports products from a spreadsheet: checked first, all or nothing", async () => {
  test.setTimeout(90_000);
  const open = manager.getByRole("main").getByRole("button", { name: "Import", exact: true });
  const panel = manager.getByRole("dialog", { name: "Import Store products" });
  await expect(async () => {
    await open.click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(manager).toHaveURL(`${origin("admin")}/products?show=store`);
  await manager.waitForTimeout(300);
  await shot("import-empty");

  // A price the database cannot take: the file is checked, and nothing can be imported.
  const input = panel.getByLabel("Spreadsheet (CSV)");
  const importButton = panel.getByRole("button", { name: /^Import/ });
  await expect(importButton).toBeDisabled();
  await input.setInputFiles(csv([...good, `e2e Broken ${stamp},,abc,,,`]));
  const results = panel.getByRole("region", { name: "Products in the file" });
  const line = (text: string) => results.getByRole("listitem").filter({ hasText: text });
  await expect(line(`e2e Broken ${stamp}`)).toContainText("Row 6: Enter the price like 3.49.");
  await expect(results.getByRole("listitem").first()).toContainText(`e2e Broken ${stamp}`);
  await expect(results.getByText("1 to fix · 2 new · 1 already in the Store")).toBeVisible();
  await expect(importButton).toBeDisabled();
  await shot("import-problem");

  // Fixed: two new products, one already in the Store, and the category they add.
  await input.setInputFiles(csv(good));
  await expect(results.getByText("2 new · 1 already in the Store")).toBeVisible();
  await expect(results.getByText(`New category: ${category}`)).toBeVisible();
  await expect(line("Bottled Water")).toContainText("Already in the Store");
  await expect(line(chips)).toContainText("Small $2.49 (12) · Large $4.99 (6)");
  expect((await sql("select count(*)::int as n from public.products where name = $1", [chips])).rows[0].n).toBe(0);

  await manager.emulateMedia({ reducedMotion: "reduce" });
  const axe = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);

  await shot("import-preview");
  await panel.getByRole("button", { name: "Import 2", exact: true }).click();
  await expect(manager.getByText("2 products imported as drafts.")).toBeVisible({ timeout: 15_000 });
  await expect(panel).toHaveCount(0);
  // Searched for, as the list comes a page at a time.
  const find = manager.getByRole("searchbox", { name: "Search products" }).last();
  await find.fill(flour);
  await expect(manager.getByRole("table", { name: "Store products" })).toContainText(flour);
  await find.fill("");
  await shot("import-done");
  const saved = await sql(
    `select p.name, o.status, o.inventory_mode, c.name as category, v.name as pack, v.barcode,
            pr.price_cents, il.on_hand::int as on_hand
     from public.products p
     join public.division_offerings o on o.product_id = p.id
     join public.category_assignments ca on ca.offering_id = o.id
     join public.categories c on c.id = ca.category_id
     join public.product_variants v on v.product_id = p.id
     join public.offering_prices pr on pr.offering_id = o.id and pr.variant_id = v.id and pr.effective @> now()
     left join public.inventory_levels il on il.variant_id = v.id
     where p.name = any($1) order by p.name, v.sort_order`,
    [[chips, flour]],
  );
  expect(saved.rows).toEqual([
    expect.objectContaining({
      name: chips,
      status: "draft",
      inventory_mode: "tracked",
      category,
      pack: "Small",
      barcode: barcode(1),
      price_cents: "249",
      on_hand: 12,
    }),
    expect.objectContaining({ name: chips, pack: "Large", barcode: barcode(2), price_cents: "499", on_hand: 6 }),
    expect.objectContaining({
      name: flour,
      status: "draft",
      inventory_mode: "tracked",
      pack: "Regular",
      price_cents: "525",
      on_hand: null,
    }),
  ]);

  // The same file again adds nothing.
  await open.click();
  await input.setInputFiles(csv(good));
  await expect(results.getByText("0 new · 3 already in the Store")).toBeVisible();
  await expect(importButton).toBeDisabled();

  // Not a spreadsheet: the reason stands where the result would be.
  await input.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(panel.getByRole("alert")).toContainText("Not a CSV file.");
  await shot("import-refused");
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel).toHaveCount(0);
});
