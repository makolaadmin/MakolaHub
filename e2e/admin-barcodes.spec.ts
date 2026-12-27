import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { resetThrottling, sql } from "./auth-helpers";
import { origin } from "./env";
import { ensureSpecAdmin, signInSpecAdmin, type SpecAdmin } from "./spec-admin";

/**
 * Barcodes in Admin (ADR-153): scan a pack, choose what it is, go on to the next. The three products
 * are the spec's own drafts, deleted at the end.
 */

test.describe.configure({ mode: "serial" });

const ADMIN: SpecAdmin = {
  username: "e2e-barcodes",
  authId: "00000000-0000-4000-8000-0000000dda06",
  staffId: "00000000-0000-4000-8000-0000000ddb06",
  displayName: "Barcodes Admin",
};
const stamp = Date.now().toString(36);
const name = (n: number) => `Scan ${stamp} item ${n}`;
/** Thirteen digits of this run, the last one worked out as on a real pack. */
const code = (n: number) => {
  const body = `29${String(Date.now()).slice(-9)}${n}`;
  const sum = [...body].reduce((all, digit, i) => all + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
};
const codes = [code(1), code(2), code(3)] as const;
let page: Page;

const scan = async (digits: string) => {
  // A hand takes longer than this from the keys to the scanner.
  await page.waitForTimeout(150);
  await page.keyboard.type(digits, { delay: 5 });
  await page.keyboard.press("Enter");
};
const line = () => page.getByRole("region", { name: "Scan" }).getByRole("status");
const missing = () => page.getByRole("region", { name: "Products without a barcode" });
const row = (n: number) => missing().getByRole("button", { name: name(n) });
const saved = async (n: number) =>
  (
    await sql(
      "select v.barcode from public.product_variants v join public.products p on p.id = v.product_id where p.name = $1",
      [name(n)],
    )
  ).rows[0].barcode;

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  for (const n of [1, 2, 3])
    await sql(
      `with p as (insert into public.products (slug, name, created_by_division_id)
                  select $1, $2, id from public.divisions where code = 'store' returning id, created_by_division_id as division),
            v as (insert into public.product_variants (product_id, name, is_default) select id, 'Regular', true from p)
       insert into public.division_offerings (division_id, product_id, status, tax_category_id)
       select division, id, 'draft', (select id from public.tax_categories order by code limit 1) from p`,
      [`scan-${stamp}-${n}`, name(n)],
    );
  page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  await signInSpecAdmin(page, ADMIN, "/barcodes");
});

test.afterAll(async () => {
  await page?.close();
  // One string, so one transaction: a product may not lose its last size on its own.
  await sql(`
    create temp table mine on commit drop as select id from public.products where slug like 'scan-${stamp}-%';
    delete from public.offering_locations where offering_id in
      (select o.id from public.division_offerings o join mine on mine.id = o.product_id);
    delete from public.division_offerings where product_id in (select id from mine);
    delete from public.product_variants where product_id in (select id from mine);
    delete from public.products where id in (select id from mine);
  `);
});

test("scan, choose the product, and the page is ready for the next", async () => {
  const box = page.getByRole("textbox", { name: "Scan a pack or find a product" });
  await expect(box).toBeFocused();
  // The first scan may come before the page's scripts have loaded.
  await expect(async () => {
    await scan(codes[0]);
    await expect(line()).toContainText(`${codes[0]}Which product is it?`, { timeout: 2_000 });
  }).toPass();
  await page.keyboard.type(name(1), { delay: 1 });
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/barcodes-choose.png` });
  await row(1).click();
  await expect(line()).toContainText(`${name(1)}${codes[0]}Undo`);
  expect(await saved(1)).toBe(codes[0]);
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/barcodes-saved.png` });
  expect((await new AxeBuilder({ page }).setLegacyMode().analyze()).violations).toEqual([]);

  // With no mouse: one product answers to what was typed, and Enter takes it.
  await scan(codes[1]);
  await page.keyboard.type(name(2), { delay: 60 });
  await page.keyboard.press("Enter");
  await expect(line()).toContainText(`${name(2)}${codes[1]}`);
  expect(await saved(2)).toBe(codes[1]);
});

test("a barcode another product has is not given twice; a wrong choice is undone", async () => {
  // As the scanner may send it, with a zero in front.
  await scan(`0${codes[0]}`);
  await expect(line()).toContainText(`is already on ${name(1)}`);
  await scan(codes[2]);
  await page.keyboard.type(name(3), { delay: 1 });
  await row(3).click();
  await line().getByRole("button", { name: "Undo" }).click();
  await expect(line()).toContainText("Scan a pack, then choose its product.");
  expect(await saved(3)).toBeNull();
});

test("the product first, then the scan; a misread is asked about", async () => {
  await page.keyboard.type(name(3), { delay: 1 });
  await row(3).click();
  await expect(line()).toContainText("Now scan it.");
  await scan(codes[2].slice(0, 12) + ((Number(codes[2][12]) + 1) % 10));
  await expect(line()).toContainText("its last digit does not fit");
  expect(await saved(3)).toBeNull();
  await line().getByRole("button", { name: "Forget this barcode" }).click();
  await page.keyboard.type(name(3), { delay: 1 });
  await row(3).click();
  await scan(codes[2]);
  await expect(line()).toContainText(`${name(3)}${codes[2]}`);
  expect(await saved(3)).toBe(codes[2]);
  await page.getByRole("radio", { name: /^With barcode/ }).click();
  const done = page.getByRole("region", { name: "Products with a barcode" });
  await expect(done.getByRole("link", { name: name(3) })).toContainText(codes[2]);
});

test("the product's own page shows both codes by name, at a small window too", async () => {
  await page
    .getByRole("region", { name: "Products with a barcode" })
    .getByRole("link", { name: name(3) })
    .click();
  await expect(page.getByRole("textbox", { name: "Barcode" })).toHaveValue(codes[2]);
  for (const width of [1366, 1920, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const text of ["Barcode", "Product code (PLU)"]) {
      const words = page.getByText(text, { exact: true });
      await words.scrollIntoViewIfNeeded();
      expect((await words.boundingBox())!.height, `${text} at ${width}`).toBeGreaterThan(10);
    }
    if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/codes-${width}.png` });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("someone who may not change the Store's products has no such page", async ({ browser }) => {
  const other = await browser.newPage();
  await other.goto(`${origin("admin")}/barcodes`);
  await expect(other).toHaveURL(/\/sign-in/);
  await other.close();
});
