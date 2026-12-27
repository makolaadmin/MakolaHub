import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";

/**
 * Deleting archived products nothing ever used (ADR-147). The spec makes its own three
 * archived Kitchen products and leaves nothing behind: one is kept while a banner links to it,
 * and goes once the banner does.
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-delete",
  authId: "00000000-0000-4000-8000-0000000dda04",
  staffId: "00000000-0000-4000-8000-0000000ddb04",
  displayName: "Delete Tester",
};
/** Only read, for its division, kind and tax category. */
const BEEF_STEW = "00000000-0000-4000-8000-0000000d0007";
const RUN = randomUUID().slice(0, 6);
const TYPO = `Zz Typo ${RUN}`;
const COPY = `Zz Copy ${RUN}`;
const PROMOTED = `Zz Promoted ${RUN}`;
const banner = randomUUID();

let page: Page;
let photo = "";

/** An archived Kitchen product, as Admin leaves one: a size, a price and a listing. */
async function archived(name: string): Promise<{ product: string; offering: string }> {
  const product = randomUUID();
  const variant = randomUUID();
  const offering = randomUUID();
  // A product and its first size go in together; the rest reads them.
  await sql(
    `with p as (
       insert into public.products (id, name, slug, kind, created_by_division_id)
       select $1::uuid, $2, 'zz-' || $1::uuid, p.kind, o.division_id
       from public.division_offerings o join public.products p on p.id = o.product_id where o.id = $3 returning id
     )
     insert into public.product_variants (id, product_id, name, is_default) select $4::uuid, id, 'Regular', true from p`,
    [product, name, BEEF_STEW, variant],
  );
  await sql(
    `insert into public.division_offerings (id, division_id, product_id, status, archived_at, tax_category_id)
     select $1::uuid, division_id, $2::uuid, 'archived', now(), tax_category_id from public.division_offerings where id = $3`,
    [offering, product, BEEF_STEW],
  );
  await sql(
    "insert into public.offering_prices (offering_id, variant_id, price_cents, effective) values ($1, $2, 1200, tstzrange(now(), null))",
    [offering, variant],
  );
  return { product, offering };
}
const exists = async (name: string) =>
  Number((await sql("select count(*) from public.products where name = $1", [name])).rows[0].count) > 0;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  const typo = await archived(TYPO);
  await archived(COPY);
  const promoted = await archived(PROMOTED);
  photo = `products/${typo.product}/${randomUUID()}.webp`;
  await sql("insert into storage.objects (bucket_id, name) values ('product-images', $1)", [photo]);
  await sql("insert into public.product_images (product_id, storage_path, width, height) values ($1, $2, 10, 10)", [
    typo.product,
    photo,
  ]);
  await sql(
    `insert into public.promo_banners (id, division_id, title, link_kind, link_offering_id, button_label, is_active, archived_at)
     select $1::uuid, division_id, 'E2E delete', 'dish', id, 'See it', false, now() from public.division_offerings where id = $2`,
    [banner, promoted.offering],
  );
  page = await browser.newPage();
  await signInSpecAdmin(page, ADMIN, "/products?show=kitchen");
});

test.afterAll(async () => {
  await sql("delete from public.promo_banners where id = $1", [banner]);
  // Only after a failed run is anything left: the test itself deletes all three.
  await sql(
    `do $$
     declare o record;
     begin
       for o in select f.id, f.product_id from public.division_offerings f join public.products p on p.id = f.product_id
                where p.name in ('${TYPO}', '${COPY}', '${PROMOTED}') loop
         perform set_config('makola.delete_checked', 'offering:' || o.id, true);
         delete from public.offering_prices where offering_id = o.id;
         delete from public.offering_locations where offering_id = o.id;
         delete from public.division_offerings where id = o.id;
         delete from public.products where id = o.product_id;
       end loop;
       perform set_config('storage.allow_delete_query', 'true', true);
       delete from storage.objects where bucket_id = 'product-images' and name = '${photo}';
     end $$`,
  );
  await page?.close();
});

test("several archived products are deleted together; one with a record is kept, with the reason", async () => {
  const search = page.getByRole("searchbox", { name: "Search products" });
  const bar = page.getByRole("region", { name: "Selected products" });
  // Retried, cleared first: what is chosen or typed before hydration does not reach the table.
  const status = page.getByRole("combobox", { name: "Status", exact: true });
  await expect(async () => {
    await status.selectOption("listed");
    await status.selectOption("archived");
    await search.fill("");
    await search.fill(RUN);
    await expect(page.getByRole("checkbox", { name: `Select ${TYPO}`, exact: true })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  for (const name of [TYPO, COPY, PROMOTED])
    await page.getByRole("checkbox", { name: `Select ${name}`, exact: true }).check();
  await expect(bar.getByText("3 selected")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Archive", exact: true })).toHaveCount(0);

  // Cancel changes nothing, and what was picked stays picked.
  await bar.getByRole("button", { name: "Delete…" }).click();
  const ask = page.getByRole("dialog", { name: "Delete 3 products?" });
  await expect(ask.getByRole("button", { name: "Cancel" })).toBeFocused();
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(bar.getByText("3 selected")).toBeVisible();
  expect(await exists(TYPO)).toBe(true);

  await bar.getByRole("button", { name: "Delete…" }).click();
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  const kept = page.getByRole("dialog", { name: "2 deleted, 1 kept" });
  await expect(kept.getByRole("listitem")).toHaveText([`${PROMOTED}Used by a promotion or an advert`]);
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/kept.png` });
  await kept.getByRole("button", { name: "Done" }).click();
  await expect(kept).toBeHidden();

  await expect(page.getByRole("checkbox", { name: `Select ${TYPO}`, exact: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: `Select ${PROMOTED}`, exact: true })).not.toBeChecked();
  expect(await exists(TYPO)).toBe(false);
  expect(await exists(COPY)).toBe(false);
  expect(await exists(PROMOTED)).toBe(true);
  // Its photo went from the storage too.
  await expect
    .poll(async () => (await sql("select 1 from storage.objects where name = $1", [photo])).rows.length)
    .toBe(0);
});

test("one archived product is deleted from its menu", async () => {
  await sql("delete from public.promo_banners where id = $1", [banner]);
  await page.getByRole("button", { name: `Actions for ${PROMOTED}` }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  const ask = page.getByRole("dialog", { name: `Delete ${PROMOTED}?` });
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/ask.png` });
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`${PROMOTED} was deleted.`)).toBeVisible();
  await expect(ask).toBeHidden();
  expect(await exists(PROMOTED)).toBe(false);
});

test("a product that is not archived offers Archive, not Delete", async () => {
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("listed");
  await page.getByRole("searchbox", { name: "Search products" }).fill("Beef Stew");
  await page.getByRole("button", { name: "Actions for Beef Stew" }).first().click();
  await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete…" })).toHaveCount(0);
});
