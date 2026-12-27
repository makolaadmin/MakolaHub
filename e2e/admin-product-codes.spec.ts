import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { resetThrottling, sql } from "./auth-helpers";
import { origin } from "./env";
import { ensureSpecAdmin, signInSpecAdmin, type SpecAdmin } from "./spec-admin";

/**
 * Barcode and product code (PLU) on the product form (ADR-153), for a dish and for a grocery. The
 * spec's products are its own drafts, deleted at the end.
 */

test.describe.configure({ mode: "serial" });

const ADMIN: SpecAdmin = {
  username: "e2e-barcodes",
  authId: "00000000-0000-4000-8000-0000000dda06",
  staffId: "00000000-0000-4000-8000-0000000ddb06",
  displayName: "Barcodes Admin",
};
const stamp = Date.now().toString(36);
const named = (what: string) => `Codes ${stamp} ${what}`;
/** Thirteen digits of this run, the last one worked out as on a real pack. */
const code = (n: number) => {
  const body = `29${String(Date.now()).slice(-9)}${n}`;
  const sum = [...body].reduce((all, digit, i) => all + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
};
const codes = [code(1), code(2), code(3), code(4)] as const;
let page: Page;

const box = (label: string) => page.getByRole("textbox", { name: label, exact: true });
const barcode = () => page.getByRole("textbox", { name: "Barcode" });
const plu = () => page.getByRole("textbox", { name: "Product code (PLU)" });
const scan = async (digits: string) => {
  // A hand takes longer than this from the keys to the scanner.
  await page.waitForTimeout(150);
  await page.keyboard.type(digits, { delay: 5 });
  await page.keyboard.press("Enter");
};
const shot = async (name: string) => {
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/${name}.png` });
};
const saved = async (what: string) =>
  (
    await sql(
      `select v.name, v.barcode, v.sku from public.product_variants v join public.products p on p.id = v.product_id
       where p.name = $1 and v.archived_at is null order by v.sort_order`,
      [named(what)],
    )
  ).rows;

/** Whether two boxes share any of the page. */
async function apart(a: Locator, b: Locator) {
  const [p, q] = [(await a.boundingBox())!, (await b.boundingBox())!];
  return p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
}

async function start(division: "kitchen" | "store") {
  await page.goto(`${origin("admin")}/products/new?for=${division}`);
  // The first scan may come before the page's scripts have loaded.
  await expect(async () => {
    await box("Name").focus();
    await scan("4006381333931");
    await expect(barcode()).toHaveValue("4006381333931", { timeout: 1_000 });
  }).toPass();
  await barcode().fill("");
  await box("Name").fill("");
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("draft");
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  await signInSpecAdmin(page, ADMIN, "/products");
});

test.afterAll(async () => {
  await page?.close();
  // As api.delete_products does it (0162): saved prices leave only with their offering.
  await sql(`
    do $$
    declare o record;
    begin
      for o in select id, product_id from public.division_offerings
               where product_id in (select id from public.products where name like 'Codes ${stamp} %') loop
        perform set_config('makola.delete_checked', 'offering:' || o.id, true);
        delete from public.offering_prices where offering_id = o.id;
        delete from public.offering_locations where offering_id = o.id;
        delete from public.division_offerings where id = o.id;
        perform set_config('makola.delete_checked', '', true);
        delete from public.inventory_levels
          where variant_id in (select id from public.product_variants where product_id = o.product_id);
        delete from public.products where id = o.product_id;
      end loop;
    end $$;
  `);
});

for (const [i, division] of (["kitchen", "store"] as const).entries()) {
  test(`a new ${division} product has both codes as plain fields; a scan fills the barcode`, async () => {
    await start(division);
    await expect(barcode()).toHaveCount(1);
    await expect(plu()).toHaveCount(1);
    // The cursor is in the name: the code goes to its own box, and the name stays as typed.
    await box("Name").fill(named(division));
    await scan(codes[i]!);
    await expect(barcode()).toHaveValue(codes[i]!);
    await expect(box("Name")).toHaveValue(named(division));
    // One that is there is not written over by a stray scan.
    await scan(codes[3]);
    await expect(barcode()).toHaveValue(codes[i]!);
    await plu().fill(`PLU-${stamp}-${i}`);
    await box("Price").fill("5");
    await shot(`codes-${division}`);
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const text of ["Barcode", "Product code (PLU)"]) {
        const words = page.getByText(text, { exact: true });
        await words.scrollIntoViewIfNeeded();
        expect((await words.boundingBox())!.height, `${text} at ${width}`).toBeGreaterThan(10);
      }
      expect(await apart(barcode(), plu()), `codes side by side at ${width}`).toBe(true);
      expect((await box("Price").boundingBox())!.x).toBeCloseTo((await box("Name").boundingBox())!.x, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await new AxeBuilder({ page }).setLegacyMode().analyze()).violations).toEqual([]);
    }
    await shot(`codes-${division}-phone`);
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.getByRole("button", { name: "Create product" }).click();
    await expect(page).toHaveURL(/created=/);
    expect(await saved(division)).toEqual([{ name: "Regular", barcode: codes[i], sku: `PLU-${stamp}-${i}` }]);
  });
}

test("a code another product has is refused under its box, with everything kept", async () => {
  await start("kitchen");
  await box("Name").fill(named("again"));
  await scan(codes[1]);
  await box("Price").fill("5");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(barcode()).toHaveAccessibleDescription("Another product already has that barcode.");
  await expect(barcode()).toBeFocused();
  await expect(box("Name")).toHaveValue(named("again"));
  expect(await saved("again")).toEqual([]);
});

test("a dish in two sizes has codes for each; scans fill them in turn, and a later save keeps them", async () => {
  await start("kitchen");
  await box("Name").fill(named("sizes"));
  await page.getByRole("button", { name: "Add size" }).click();
  const size = page.getByRole("textbox", { name: "Size" });
  await size.nth(0).fill("Small");
  await size.nth(1).fill("Large");
  await page.getByRole("textbox", { name: "Price" }).nth(0).fill("5");
  await page.getByRole("textbox", { name: "Price" }).nth(1).fill("9");
  await box("Name").focus();
  await scan(codes[2]);
  await scan(codes[3]);
  await expect(barcode().nth(0)).toHaveValue(codes[2]);
  await expect(barcode().nth(1)).toHaveValue(codes[3]);
  await plu().nth(1).fill(`PLU-${stamp}-L`);
  await shot("codes-sizes");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/created=/);
  const both = [
    { name: "Small", barcode: codes[2], sku: null },
    { name: "Large", barcode: codes[3], sku: `PLU-${stamp}-L` },
  ];
  expect(await saved("sizes")).toEqual(both);

  await page.goto(`${origin("admin")}/products?q=${encodeURIComponent(named("sizes"))}`);
  await page.getByRole("link", { name: named("sizes"), exact: true }).click();
  await expect(barcode().nth(1)).toHaveValue(codes[3]);
  await page.getByRole("textbox", { name: "Price" }).nth(0).fill("6");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/saved=/);
  expect(await saved("sizes")).toEqual(both);
});
