import { expect, test, type Locator, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { phonePhoto, PICTURE, storedPictures } from "./picture-helpers";
import { receiveItems, removeDeliveries, returnSold } from "./receive-helpers";

/**
 * The Store in Makola Admin (M5.1, ADR-083): a Store manager (`smanager`, two-step
 * sign-in, used by this spec only) runs products, stock, orders, hours, ordering,
 * promotions and reports without seeing the Kitchen, and the reverse.
 */

test.describe.configure({ mode: "serial" });

let page: Page;
const run = Date.now();
const name = `Test rice ${run.toString(36)}`;
const supplier = `Test supplier ${run.toString(36)}`;
const barcodes = [String(run), String(run + 1)] as const;
/** A real photo, one pixel wide. */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const admin = (path: string) => `${origin("admin")}${path}`;
const priceOf = async (division: string) =>
  (
    await sql(
      `select p.price_cents from public.offering_prices p
       join public.division_offerings o on o.id = p.offering_id
       join public.divisions d on d.id = o.division_id
       join public.products pr on pr.id = o.product_id
       where pr.name = 'Bottled Water' and d.code = $1 and p.effective @> now()`,
      [division],
    )
  ).rows[0].price_cents;

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'smanager')",
  );
  page = await browser.newPage();
  await signInStaff(page, "admin", "smanager", "/products");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/products"));
});

test.afterAll(async () => {
  await page.close();
  await removeDeliveries(supplier, "keep");
  await returnSold(`Store ${run.toString(36)}`, `Both ${run.toString(36)}`);
});

/** Searches a list, which comes a page at a time, until it shows the item. */
const find = async (list: "products" | "stock", item: string) => {
  const search = page.getByRole("searchbox", { name: `Search ${list}` }).last();
  // The page may not be listening yet.
  await expect(async () => {
    await search.fill("");
    await search.fill(item);
    await expect(page.getByRole("table").first()).toContainText(item, { timeout: 2_000 });
  }).toPass();
  return search;
};

test("a Store manager sees the Store only", async () => {
  const table = page.getByRole("table", { name: "Store products" });
  const search = await find("products", "Evasda Tom Brown");
  await search.fill("jollof rice");
  await expect(page.getByRole("link", { name: /Tom Brown/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Jollof Rice/ })).toHaveCount(0);
  await search.fill("");
  await expect(table.getByRole("columnheader", { name: "Prep time" })).toHaveCount(0);
  const rail = page.getByRole("navigation", { name: "Admin" });
  await expect(rail.getByRole("link", { name: "Categories" })).toHaveAttribute("href", "/categories");
  await expect(rail).not.toContainText("Options & extras");
  // Devices is there for the Store's packing displays (ADR-095; e2e/store-display.spec.ts).
  await expect(rail.getByRole("link", { name: "Devices" })).toHaveAttribute("href", "/devices");
  // One division: nothing to choose.
  await page.goto(admin("/store/categories"));
  await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Kitchen or Store" })).toHaveCount(0);
  // Categories is one list (ADR-093): the Store's, whichever division the link names.
  await page.goto(admin("/kitchen/categories"));
  await expect(page).toHaveURL(admin("/categories?show=kitchen"));
  await expect(
    page
      .getByRole("main")
      .getByText(/in the Store/)
      .first(),
  ).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Jollof Rice");
  await page.goto(admin("/kitchen/hours"));
  await expect(page.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  // Orders is one page (ADR-093): with one division there is nothing to filter.
  await page.goto(admin("/kitchen/orders"));
  await expect(page).toHaveURL(admin("/orders?show=kitchen"));
  await expect(page.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Kitchen or Store" })).toHaveCount(0);
  // Products too: old links arrive on the one list.
  await page.goto(admin("/kitchen/products"));
  await expect(page).toHaveURL(admin("/products?show=kitchen"));
  await expect(page.getByRole("table", { name: "Store products" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Kitchen or Store" })).toHaveCount(0);
  // Stock too: the Store's items, whichever division the link names.
  await page.goto(admin("/kitchen/stock"));
  await expect(page).toHaveURL(admin("/stock?show=kitchen"));
  await find("stock", "Evasda Tom Brown");
  await expect(page.getByRole("combobox", { name: "Kitchen or Store" })).toHaveCount(0);
});

test("a Kitchen product does not open in the Store", async () => {
  const { rows } = await sql(
    `select o.id from public.division_offerings o join public.divisions d on d.id = o.division_id
     where d.code = 'kitchen' limit 1`,
  );
  await page.goto(admin(`/products/${rows[0].id}`));
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
});

test("a grocery product has packs with barcodes; a refused save keeps what was typed", async () => {
  await page.goto(admin("/products"));
  await expect(async () => {
    await page.getByRole("button", { name: "New product" }).click();
    await expect(page).toHaveURL(admin("/products/new?for=store"), { timeout: 2_000 });
  }).toPass();
  await expect(page.getByLabel("Prep time")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Options & extras" })).toHaveCount(0);
  // Groceries are counted, and most are exempt.
  await expect(page.getByRole("combobox", { name: "Stock" })).toHaveValue("tracked");
  await expect(page.getByRole("combobox", { name: "Tax" }).locator("option:checked")).toContainText(/grocer/i);

  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  // One price to start with, and nothing about packs (owner, 2026-12-27); the first press names it.
  const pack = page.getByRole("textbox", { name: "Pack" });
  await expect(page.getByRole("heading", { name: "Price", exact: true })).toBeVisible();
  await expect(pack).toHaveCount(0);
  await page.getByRole("button", { name: "Add pack" }).click();
  await expect(pack).toBeFocused();
  await pack.nth(0).fill("5 lb bag");
  await page.getByRole("button", { name: "Add pack" }).click();
  await pack.nth(1).fill("10 lb bag");
  await page.getByRole("textbox", { name: "Price" }).nth(0).fill("8.99");
  await page.getByRole("textbox", { name: "Price" }).nth(1).fill("15.49");
  await page.getByRole("textbox", { name: "Barcode" }).nth(0).fill(barcodes[0]);
  // A scanner ends with Enter, which must not save the form.
  await page.getByRole("textbox", { name: "Barcode" }).nth(0).press("Enter");
  await page.getByRole("textbox", { name: "Barcode" }).nth(1).fill(barcodes[0]);
  await page.getByRole("textbox", { name: "Product code (PLU)" }).nth(0).fill(`RICE-${run}`);
  // The same rice, loose: priced per lb and sold at the till only (ADR-089).
  await page.getByRole("button", { name: "Add pack" }).click();
  await page.getByRole("combobox", { name: "Per" }).nth(2).selectOption("lb");
  await expect(pack.nth(2)).toHaveValue("Per lb");
  await page.getByRole("textbox", { name: "Price" }).nth(2).fill("1.79");
  await expect(page.getByText("By weight: till only")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveCount(0);

  // A photo that cannot be used is refused before anything is saved (ADR-100).
  const problem = page.locator("[popover]").getByRole("alert");
  await page
    .locator('input[name="photo"]')
    .setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: TINY_PNG });
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(problem).toHaveText("Photos need to be at least 300px on each side.");
  const made = await sql("select count(*)::int as n from public.products where name = $1", [name]);
  expect(made.rows[0].n).toBe(0);
  await page.locator('input[name="photo"]').setInputFiles([]);

  await page.getByRole("button", { name: "Create product" }).click();
  // It pops up where the person is looking, and stands under the packs (owner request, 2026-12-23).
  await expect(problem).toHaveText("Another product already has that barcode.");
  await expect(problem).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("textbox", { name: "Barcode" }).first()).toBeFocused();
  await expect(page.getByText("Another product already has that barcode.")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(name);

  await page.getByRole("textbox", { name: "Barcode" }).nth(1).fill(barcodes[1]);
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/products\?created=[0-9a-f-]{36}$/);
  await expect(page.getByRole("status")).toHaveText(`“${name}” was created.`);

  // Scanning a pack into the search finds its product.
  await page.getByRole("searchbox", { name: "Search products" }).last().fill(barcodes[1]);
  const table = page.getByRole("table", { name: "Store products" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("3 packs");
  // The price in the list is a pack's, not the cheaper one per lb.
  await expect(table).toContainText("$8.99");
  const saved = await sql(
    `select v.name, v.barcode, v.sku, v.sold_by::text, v.unit_of_measure::text as unit, v.quantity_step::float as step from public.product_variants v join public.products p on p.id = v.product_id
     where p.name = $1 order by v.sort_order`,
    [name],
  );
  expect(saved.rows).toEqual([
    { name: "5 lb bag", barcode: barcodes[0], sku: `RICE-${run}`, sold_by: "unit", unit: "each", step: 1 },
    { name: "10 lb bag", barcode: barcodes[1], sku: null, sold_by: "unit", unit: "each", step: 1 },
    { name: "Per lb", barcode: null, sku: null, sold_by: "weight", unit: "lb", step: 0.01 },
  ]);

  // What a saved one is sold by stays: its stock is counted in it.
  await table.getByRole("link", { name, exact: true }).click();
  const per = page.getByRole("combobox", { name: "Per" });
  await expect(per.nth(2)).toHaveValue("lb");
  await expect(per.nth(2)).toBeDisabled();
  await page.getByRole("textbox", { name: "Price" }).nth(2).fill("1.89");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);

  // A new pack on a product already on sale is saved with its price (ADR-099).
  await page.getByRole("searchbox", { name: "Search products" }).last().fill(barcodes[1]);
  await table.getByRole("link", { name, exact: true }).click();
  await expect(async () => {
    if ((await pack.count()) === 3) await page.getByRole("button", { name: "Add pack" }).click();
    await expect(pack).toHaveCount(4, { timeout: 1_000 });
  }).toPass();
  await pack.nth(3).fill("20 lb bag");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(problem).toHaveText("Enter each price like 12.99.");
  await expect(problem).toBeInViewport({ ratio: 1 });
  await page.getByRole("textbox", { name: "Price" }).nth(3).fill("27.99");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/products\?saved=/);
  const added = await sql(
    `select op.price_cents::int as cents from public.offering_prices op
     join public.product_variants v on v.id = op.variant_id join public.products p on p.id = v.product_id
     where p.name = $1 and v.name = '20 lb bag' and op.effective @> now()`,
    [name],
  );
  expect(added.rows).toEqual([{ cents: 2799 }]);

  // Two packs swap barcodes in one save (ADR-100).
  await page.getByRole("searchbox", { name: "Search products" }).last().fill(barcodes[1]);
  await table.getByRole("link", { name, exact: true }).click();
  const codes = page.getByRole("textbox", { name: "Barcode" });
  for (const [first, second] of [
    [barcodes[1], barcodes[0]],
    [barcodes[0], barcodes[1]],
  ] as const) {
    await expect(async () => {
      await codes.nth(0).fill(first);
      await codes.nth(1).fill(second);
      await expect(codes.nth(0)).toHaveValue(first, { timeout: 500 });
      await expect(codes.nth(1)).toHaveValue(second, { timeout: 500 });
    }).toPass();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/products\?saved=/);
    const swapped = await sql(
      `select v.name from public.product_variants v join public.products p on p.id = v.product_id
       where p.name = $1 and v.barcode = $2`,
      [name, first],
    );
    expect(swapped.rows).toEqual([{ name: "5 lb bag" }]);
    await page.getByRole("searchbox", { name: "Search products" }).last().fill(barcodes[1]);
    await table.getByRole("link", { name, exact: true }).click();
    await expect(codes.nth(0)).toHaveValue(first);
  }
});

test("its stock is received in the Store", async () => {
  await page.goto(admin("/stock"));
  const row = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "5 lb bag" });
  await receiveItems(page, { supplier, items: [{ name: `${name} 5 lb`, quantity: "24" }] });
  await find("stock", name);
  await expect(row).toContainText("24");
  // The old address of Receiving opens the history on its kind (ADR-092, ADR-112).
  await page.goto(admin("/store/stock/received"));
  await expect(page).toHaveURL(admin("/stock?show=store&history=received"));
  const history = page.getByRole("dialog", { name: "Stock history" });
  await expect(history.getByRole("row").filter({ hasText: name })).toContainText("+24");
});

test("loose stock is received by weight", async () => {
  await page.goto(admin("/stock"));
  const row = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "Per lb" });
  await find("stock", name);
  await expect(row).toContainText("0 lb");
  const panel = page.getByRole("dialog", { name: "Receive items" });
  await expect(async () => {
    await page.getByRole("button", { name: "Receive items" }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption({ label: supplier });
  await panel.getByText("No invoice came").click();
  const finder = panel.getByRole("combobox", { name: "Add an item" });
  // A scanned barcode adds one each time, without leaving the field; it is taken off again here.
  for (let scan = 0; scan < 2; scan++) {
    await finder.fill(barcodes[1]);
    await finder.press("Enter");
    await expect(finder).toBeFocused();
  }
  await expect(panel.getByLabel(/^Quantity, /)).toHaveValue("2");
  await panel.getByRole("button", { name: `Remove ${name}` }).click();
  await finder.fill("0000000");
  await expect(panel.getByText("No item has this barcode")).toBeVisible();
  await finder.fill(`${name} per lb`);
  await finder.press("Enter");
  await panel.getByLabel(/^Weight in lb, /).fill("12.35");
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(`Delivery from ${supplier} received.`)).toBeVisible();
  await expect(row).toContainText("12.35 lb");
});

test("the history opens over Stock, on each kind of change", async () => {
  await page.goto(admin("/stock"));
  const menu = page.getByRole("navigation", { name: "Admin" });
  for (const gone of ["Receiving", "Adjustments", "Stock counts", "Stock history"]) {
    await expect(menu.getByRole("link", { name: gone, exact: true })).toHaveCount(0);
  }
  const history = page.getByRole("dialog", { name: "Stock history" });
  await expect(async () => {
    await page.getByRole("button", { name: "History" }).click({ timeout: 1_000 });
    await expect(history).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const weighed = history.getByRole("row").filter({ hasText: name }).filter({ hasText: "Per lb" });
  // All is first, and a weight says its unit.
  await expect(weighed).toContainText("+12.35 lb");
  const kinds = history.getByRole("combobox", { name: "Kind of change" });
  for (const kind of ["received", "adjustments", "counts", "sold", "all"]) {
    await kinds.selectOption(kind);
    await expect(page).toHaveURL(admin(`/stock?history=${kind}`));
    // A refresh keeps it open, on the same kind.
    if (kind === "received") {
      await page.reload();
      await expect(kinds).toHaveValue(kind);
      await expect(weighed).toContainText("+12.35 lb");
    }
  }
  await history.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(admin("/stock"));
  await expect(menu.locator('[aria-current="page"]')).toHaveText("Stock");
});

test("a shared product keeps its own price in each division", async () => {
  const [kitchen, store] = [await priceOf("kitchen"), await priceOf("store")];
  const setPrice = async (text: string) => {
    await page.goto(admin("/products"));
    await find("products", "Bottled Water");
    await page.getByRole("link", { name: "Bottled Water", exact: true }).click();
    await page.getByRole("textbox", { name: "Price" }).fill(text);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/products\?saved=/);
  };
  await setPrice("1.37");
  expect(await priceOf("store")).toEqual(expect.anything());
  expect(Number(await priceOf("store"))).toBe(137);
  expect(await priceOf("kitchen")).toEqual(kitchen);
  await setPrice((Number(store) / 100).toFixed(2));

  // Its name is the Kitchen's too: a Store manager alone cannot change it.
  await find("products", "Bottled Water");
  await page.getByRole("link", { name: "Bottled Water", exact: true }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Store Water");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/The Kitchen and the Store both sell this/)).toBeVisible();
});

test("a grocery order goes from Scheduled to Picked up, and the Kitchen never lists it", async ({ browser }) => {
  const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
  const customer = `Store ${run.toString(36)}`;
  await sql(
    `select api.place_order(jsonb_build_object(
       'channel', 'online', 'origin_app', 'store', 'location_id', $1::uuid,
       'customer', jsonb_build_object('name', $2::text, 'email', $6::text, 'phone', $7::text),
       'idempotency_key', gen_random_uuid(),
       'groups', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'method', 'pickup',
         'scheduled_for', api.pickup_times('store', 3) -> 'slots' -> -1)),
       'lines', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'offering_id', $4::uuid,
         'variant_id', $5::uuid, 'quantity', 1))))`,
    [
      id("1"),
      customer,
      id("d2"),
      id("d0009"),
      id("c0081"),
      // Its own contact details: online orders are limited per phone and email.
      `store-${run.toString(36)}@example.test`,
      `+1832555${String(run).slice(-4)}`,
    ],
  );
  await page.goto(admin("/orders"));
  await page.getByLabel("Status", { exact: true }).selectOption("all");
  const row = page.getByRole("row").filter({ hasText: customer });
  await expect(row).toContainText("Evasda Tom Brown");
  await row.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  const step = async (action: string, status: string) => {
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByText(status, { exact: true }).first()).toBeVisible();
  };
  await step("Start now", "New");
  await step("Accept", "Accepted");
  await step("Start preparing", "Preparing");
  await step("Mark ready", "Ready");
  await page.getByRole("button", { name: "Take payment" }).click();
  const dialog = page.getByRole("dialog", { name: /^Take payment/ });
  await dialog.getByLabel("Cash received").fill("50");
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog).toBeHidden();
  await step("Picked up", "Picked up");
  await expect(page.getByRole("region", { name: "History" })).not.toContainText("Kitchen");
  const group = new URL(page.url()).pathname.split("/").pop();

  const kitchen = await browser.newPage();
  await signInStaff(kitchen, "admin", "kstaff", "/orders");
  await expect(kitchen.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
  await expect(kitchen.getByRole("main")).not.toContainText(customer);
  expect((await kitchen.goto(admin(`/orders/${group}`)))?.status()).toBe(404);
  await kitchen.close();
});

test("the other Store pages open with the Store's own words", async () => {
  const pages: [string, RegExp][] = [
    ["/orders", /Orders/],
    ["/categories", /in the Store/],
    ["/store/hours", /Opening hours/],
    ["/store/ordering", /Store location/],
    ["/promotions", /Promotions/],
    ["/reports", /^Reports$/],
    ["/stock", /^Stock$/],
  ];
  for (const [path, text] of pages) {
    await page.goto(admin(path));
    const main = page.getByRole("main");
    await expect(main.getByText(text).first()).toBeVisible();
    // Ordering names it once: the till setting both share.
    if (path !== "/store/ordering") await expect(main).not.toContainText("Kitchen");
  }
});

test("EBT SNAP is off until groceries are marked and it is switched on (ADR-109)", async () => {
  const outlet = "00000000-0000-4000-8000-00000000a0c2";
  const offerings = `select o.id, o.snap_eligible as marked from public.division_offerings o
    join public.divisions d on d.id = o.division_id where d.code = 'store'`;
  const { rows: before } = await sql(offerings);
  const { rows: switched } = await sql("select ebt_snap_enabled as on from public.division_locations where id = $1", [
    outlet,
  ]);
  const card = page.getByRole("region", { name: "EBT SNAP" });
  const accept = card.getByRole("switch", { name: "Accept EBT at the till" });
  try {
    await sql(
      "update public.division_offerings o set snap_eligible = false from public.divisions d where d.id = o.division_id and d.code = 'store'",
    );
    await sql("update public.division_locations set ebt_snap_enabled = false where id = $1", [outlet]);
    await page.goto(admin("/store/ordering"));
    await expect(card).toContainText("0 groceries marked");
    await expect(accept).toBeDisabled();
    await expect(async () => {
      await card.getByRole("button", { name: /^Mark \d+ tax-free/ }).click({ timeout: 2_000 });
      await expect(card.getByRole("button")).toHaveCount(0, { timeout: 5_000 });
    }).toPass();
    await expect(accept).toBeEnabled();
    if (process.env.MAKOLA_SHOTS) await card.screenshot({ path: `${process.env.MAKOLA_SHOTS}/admin-ebt.png` });
    await accept.click({ force: true });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Ordering settings saved.")).toBeVisible();
    expect(
      (await sql("select ebt_snap_enabled as on from public.division_locations where id = $1", [outlet])).rows[0].on,
    ).toBe(true);

    // Each product has its own switch, and saving it changes nothing else.
    await page.goto(admin("/products"));
    await find("products", name);
    await page.getByRole("link", { name }).first().click();
    const eligible = page.getByRole("switch", { name: "EBT eligible" });
    const was = await eligible.isChecked();
    await expect(eligible).toBeEnabled();
    await eligible.click({ force: true });
    await page.getByRole("button", { name: /^Save/ }).first().click();
    await expect
      .poll(
        async () =>
          (
            await sql(
              `select o.snap_eligible as marked from public.division_offerings o
               join public.products p on p.id = o.product_id where p.name = $1`,
              [name],
            )
          ).rows[0].marked,
      )
      .toBe(!was);
  } finally {
    await sql(
      "update public.division_offerings set snap_eligible = (id = any($1::uuid[])) where id = any($2::uuid[])",
      [before.filter((o) => o.marked).map((o) => o.id), before.map((o) => o.id)],
    );
    await sql("update public.division_locations set ebt_snap_enabled = $2 where id = $1", [outlet, switched[0].on]);
  }
});

test("every photo of a product goes in one save, whatever its size", async () => {
  test.setTimeout(120_000);
  const heavy = `Test photos ${run.toString(36)}`;
  await page.goto(admin("/products/new?for=store"));
  const taken = await phonePhoto(page);
  const shot = (n: string) => ({ ...taken, name: `${n}.jpg` });

  await page.getByRole("textbox", { name: "Name", exact: true }).fill(heavy);
  const pack = page.getByRole("textbox", { name: "Pack" });
  await expect(async () => {
    if ((await pack.count()) < 2) await page.getByRole("button", { name: "Add pack" }).click();
    await expect(pack).toHaveCount(2, { timeout: 1_000 });
  }).toPass();
  for (const [i, size] of ["Small", "Large"].entries()) {
    await pack.nth(i).fill(size);
    await page.getByRole("textbox", { name: "Price" }).nth(i).fill("5");
    await page.getByLabel(`Photo for ${size}`).setInputFiles(shot(size));
  }
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("draft");
  await page.getByLabel("Photo", { exact: true }).setInputFiles(shot("main"));
  const more = page.getByLabel("Add more photos");
  for (let i = 0; i < 8; i += 2) await more.setInputFiles([shot(`more ${i}`), shot(`more ${i + 1}`)]);
  await expect(page.getByRole("list", { name: "More photos" }).getByRole("img", { includeHidden: true })).toHaveCount(
    8,
  );
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/products\?created=/, { timeout: 60_000 });

  const { rows } = await sql(
    `select i.storage_path as path, i.width, i.height from public.product_images i
     join public.products p on p.id = i.product_id where p.name = $1`,
    [heavy],
  );
  expect(rows).toHaveLength(11);
  expect(rows.every((r) => r.width === 1200 && r.height === 900)).toBe(true);
  const files = rows.map((r) => r.path as string);
  expect(await storedPictures(files)).toHaveLength(11);

  // Nothing of it stays: archived, then deleted with its files.
  await page.goto(admin(`/products?q=${encodeURIComponent(heavy)}`));
  await page.getByRole("button", { name: `Actions for ${heavy}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: `Actions for ${heavy}` })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("archived");
  await page.getByRole("button", { name: `Actions for ${heavy}` }).click();
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: `Actions for ${heavy}` })).toHaveCount(0);
  await expect.poll(() => storedPictures(files)).toEqual([]);
});

test("a brand is typed on a product, gets a logo, and has its page in the Store (ADR-150)", async ({ browser }) => {
  const brand = `Test brand ${run.toString(36)}`;
  const renamed = `Tasty brand ${run.toString(36)}`;
  const slug = brand.toLowerCase().replace(/ /g, "-");
  const table = page.getByRole("table", { name: "Brands" });
  const row = (text: string) => table.getByRole("row").filter({ hasText: text });
  const logo = async (): Promise<string | null> =>
    (await sql("select image_path from public.brands where slug = $1", [slug])).rows[0].image_path;
  const store = await browser.newPage();
  const shelf = `${origin("store")}/brand/${slug}`;
  try {
    // Typed on the product: the box offers to add it, and the save makes it.
    await page.goto(admin(`/products?q=${encodeURIComponent(name)}`));
    await page.getByRole("table", { name: "Store products" }).getByRole("link", { name, exact: true }).click();
    const box = page.getByRole("combobox", { name: "Brand" });
    await expect(async () => {
      await box.fill("");
      await box.fill(brand);
      await expect(page.getByRole("option", { name: `Add “${brand}”` })).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await box.press("ArrowDown");
    await box.press("Enter");
    await expect(page.getByRole("listbox", { name: "Brands" })).toBeHidden();
    await expect(box).toHaveValue(brand);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/products\?saved=/);

    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Brands" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Brands" })).toBeVisible();
    await expect(async () => {
      await page.getByRole("searchbox", { name: "Search brands" }).fill("");
      await page.getByRole("searchbox", { name: "Search brands" }).fill(brand.toUpperCase());
      await expect(table.getByRole("row")).toHaveCount(2, { timeout: 1_000 });
    }).toPass();

    // A logo and a new name, which the product takes; its address stays.
    await row(brand).getByText(brand).click();
    const panel = page.getByRole("dialog", { name: brand });
    await expect(panel).toContainText("1 product");
    await panel.getByLabel("Brand logo").setInputFiles(await phonePhoto(page));
    await panel.getByRole("textbox", { name: "Name" }).fill(renamed);
    await panel.getByRole("button", { name: "Save brand" }).click();
    await expect(panel).toBeHidden();
    const { rows } = await sql("select brand from public.products where name = $1", [name]);
    expect(rows).toEqual([{ brand: renamed }]);
    const picture = (await logo())!;
    expect(await storedPictures([picture])).toEqual([picture]);

    await store.goto(shelf);
    await expect(store.getByRole("heading", { level: 1, name: renamed })).toBeVisible();
    await expect(store.getByRole("main").locator(`img[src*="${picture}"]`)).toBeVisible();
    await expect(store.getByRole("list", { name: "Products" }).getByRole("article")).toHaveCount(1);

    // Hidden: no page, no tile. Its product stays for sale.
    await page.getByRole("searchbox", { name: "Search brands" }).fill(renamed);
    const shown = page.getByRole("switch", { name: `Show ${renamed} in the Store` });
    await shown.click();
    await expect(page.getByRole("status")).not.toContainText("wrong");
    await expect
      .poll(async () => (await sql("select is_visible from public.brands where slug = $1", [slug])).rows[0].is_visible)
      .toBe(false);
    expect((await store.goto(shelf))!.status()).toBe(404);
    await store.goto(`${origin("store")}/brands`);
    await expect(store.getByRole("link", { name: renamed })).toHaveCount(0);
    await store.goto(`${origin("store")}/search?q=${encodeURIComponent(name)}`);
    await expect(store.getByRole("article").filter({ hasText: name })).toBeVisible();

    // With a product it cannot be deleted; without one it can, and its logo goes too.
    const remove = async () => {
      await row(renamed)
        .getByRole("button", { name: `Actions for ${renamed}` })
        .click();
      await page.getByRole("menuitem", { name: "Delete…" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    };
    await remove();
    await expect(page.getByRole("alert").filter({ hasText: "Products have this brand" })).toBeVisible();
    await sql("update public.products set brand = null where name = $1", [name]);
    await remove();
    await expect(row(renamed)).toHaveCount(0);
    expect(await storedPictures([picture])).toEqual([]);
  } finally {
    await store.close();
    await sql("update public.products set brand = null where name = $1", [name]);
    await sql("delete from public.brands where slug = $1", [slug]);
  }
});

test("a new category is the Store's; then the test product is archived", async () => {
  const category = `Test grains ${run.toString(36)}`;
  await page.goto(admin("/store/categories"));
  const dialog = page.getByRole("dialog", { name: "New category" });
  await expect(async () => {
    await page.getByRole("button", { name: "New category" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByPlaceholder("e.g. Rice & grains").fill(category);
  await dialog.getByRole("button", { name: "Create category" }).click();
  const row = page.getByRole("row").filter({ hasText: category });
  await expect(row).toBeVisible();
  const { rows } = await sql(
    "select d.code from public.categories c join public.divisions d on d.id = c.division_id where c.name = $1",
    [category],
  );
  expect(rows).toEqual([{ code: "store" }]);

  // Its tile photo: a replaced or removed one leaves the storage (ADR-148).
  const photo = async (): Promise<string | null> =>
    (await sql("select image_path from public.categories where name = $1", [category])).rows[0].image_path;
  const save = async (change: (panel: Locator) => Promise<void>) => {
    await row.getByRole("button", { name: `Actions for ${category}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const panel = page.getByRole("dialog", { name: category });
    await change(panel);
    await panel.getByRole("button", { name: /^Save/ }).click();
    await expect(panel).toBeHidden();
  };
  await save(async (panel) => panel.getByLabel("Category photo").setInputFiles(await phonePhoto(page)));
  const first = (await photo())!;
  expect(await storedPictures([first])).toEqual([first]);
  await save((panel) => panel.getByLabel("Category photo").setInputFiles(PICTURE));
  const second = (await photo())!;
  expect(await storedPictures([first, second])).toEqual([second]);
  await save((panel) => panel.getByRole("button", { name: "Remove photo" }).click());
  expect(await photo()).toBeNull();
  expect(await storedPictures([first, second])).toEqual([]);

  await row.getByRole("button", { name: `Actions for ${category}` }).click();
  await page.getByRole("menuitem", { name: /^Archive/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
  await expect(row).toHaveCount(0);

  await page.goto(admin(`/products?q=${encodeURIComponent(name)}`));
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("table", { name: "Store products" })).toHaveCount(0);
});

test("Kitchen staff cannot open the Store", async ({ browser }) => {
  const other = await browser.newPage();
  await signInStaff(other, "admin", "kstaff", "/store/hours");
  await expect(other.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await other.close();
});

test("Orders lists the Kitchen and the Store together, with a filter (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  try {
    const customer = `Both ${run.toString(36)}`;
    const order = async () =>
      (
        await sql(
          `select o.display_number, g.id, d.code from public.fulfillment_groups g
           join public.orders o on o.id = g.order_id join public.divisions d on d.id = g.division_id
           where o.contact_name = $1 order by d.code`,
          [customer],
        )
      ).rows as { display_number: string; id: string; code: string }[];
    await page.goto(admin("/orders"));
    const sides = page.getByRole("combobox", { name: "Kitchen or Store" });
    const pick = (label: "all" | "kitchen" | "store") => sides.selectOption(label);
    await expect(sides).toHaveValue("all");
    // Its own filter, so the switch in the top bar is not drawn here.
    // Hydrated once a choice reaches the address; the Kitchen's orders are shown meanwhile.
    await expect(async () => {
      await pick("kitchen");
      await expect(page).toHaveURL(admin("/orders?show=kitchen"), { timeout: 1_000 });
    }).toPass();

    await sql(
      `with slot as (
         select min((k #>> '{}')::timestamptz) as at
         from jsonb_array_elements(api.pickup_times('kitchen', 3) -> 'slots') k
         where (k #>> '{}') in (select s #>> '{}' from jsonb_array_elements(api.pickup_times('store', 3) -> 'slots') s)),
       line as (
         select o.division_id, o.id as offering_id, v.id as variant_id
         from public.division_offerings o join public.products p on p.id = o.product_id
         join public.divisions d on d.id = o.division_id
         join public.product_variants v on v.product_id = p.id and v.archived_at is null
         where (d.code, p.slug) in (('kitchen', 'bottled-water'), ('store', 'chin-chin')))
       select api.place_order(jsonb_build_object(
         'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
         'customer', jsonb_build_object('name', $1::text, 'email', $2::text),
         'groups', (select jsonb_agg(jsonb_build_object('division_id', l.division_id, 'method', 'pickup',
                      'scheduled_for', (select at from slot))) from line l),
         'lines', (select jsonb_agg(jsonb_build_object('division_id', l.division_id, 'offering_id', l.offering_id,
                     'variant_id', l.variant_id, 'quantity', 1)) from line l)))`,
      [customer, `both-${run.toString(36)}@example.test`],
    );
    const [kitchen, store] = await order();
    const row = (side: string) => page.getByRole("row").filter({ hasText: customer }).filter({ hasText: side });
    const status = page.getByLabel("Status", { exact: true });
    // The choice survives a reload; each division's part is a row of its own.
    await page.reload();
    await expect(async () => {
      await status.selectOption("scheduled");
      await status.selectOption("all");
      await expect(row(`${kitchen!.display_number}-K`)).toContainText("Kitchen", { timeout: 1_000 });
    }).toPass();
    await expect(row(`${store!.display_number}-S`)).toHaveCount(0);
    await pick("store");
    await expect(page).toHaveURL(admin("/orders?show=store"));
    await expect(row(`${store!.display_number}-S`)).toContainText("Store");
    await expect(row(`${kitchen!.display_number}-K`)).toHaveCount(0);
    await pick("all");
    await expect(page).toHaveURL(admin("/orders"));
    await expect(row(customer)).toHaveCount(2);

    // A new order of the division filtered out is still announced, and Show brings it in.
    await pick("kitchen");
    await sql(
      `update public.fulfillment_groups
       set status = 'pending', hold_reason = null, released_at = now(), version = version + 1 where id = $1`,
      [store!.id],
    );
    // Its Kitchen part may come due at the same moment: then one alert names both.
    const alert = page
      .getByRole("alert")
      .filter({ hasText: /new order/i })
      .filter({ hasText: `${store!.display_number}-S` });
    await expect(alert).toBeVisible({ timeout: 25_000 });
    await alert.getByRole("button", { name: "Show" }).click();
    await expect(page).toHaveURL(admin("/orders"));
    await expect(row(`${store!.display_number}-S`)).toBeVisible();

    // Old links still arrive.
    await page.goto(admin(`/store/orders/${store!.id}`));
    await expect(page).toHaveURL(admin(`/orders/${store!.id}`));
    await expect(page.getByRole("heading", { level: 1, name: `Order ${store!.display_number}-S` })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Store total");
    await page.goto(admin("/store/orders?date=2026-12-01"));
    await expect(page).toHaveURL(admin("/orders?show=store&date=2026-12-01"));
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("Stock lists the Kitchen and the Store together, and each keeps its own count (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, and the Kitchen's Bottled Water, which the Store
  // tracks already, tracks stock (and keeps selling), for this test only.
  const role = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  const water = (
    await sql(
      `select o.id::text, o.inventory_mode::text as mode, il.id::text as place,
              ol.inventory_location_id::text as kept, v.id::text as variant
       from public.division_offerings o join public.products p on p.id = o.product_id
       join public.divisions d on d.id = o.division_id
       join public.offering_locations ol on ol.offering_id = o.id
       join public.inventory_locations il on il.division_location_id = ol.division_location_id
       join public.product_variants v on v.product_id = p.id and v.archived_at is null
       where d.code = 'kitchen' and p.name = 'Bottled Water'`,
    )
  ).rows[0] as { id: string; mode: string; place: string; kept: string | null; variant: string };
  const levels = () =>
    sql(`select on_hand::text from public.inventory_levels where inventory_location_id = $1 and variant_id = $2`, [
      water.place,
      water.variant,
    ]);
  const before = (await levels()).rows[0]?.on_hand as string | undefined;
  const since = new Date().toISOString();
  const mode = (value: string) =>
    sql(`update public.division_offerings set inventory_mode = $2::public.inventory_mode where id = $1`, [
      water.id,
      value,
    ]);
  const note = `Both stock ${run.toString(36)}`;
  try {
    await mode("tracked_allow_negative");
    await page.goto(admin("/stock"));
    const sides = page.getByRole("combobox", { name: "Kitchen or Store" });
    const pick = (label: "all" | "kitchen" | "store") => sides.selectOption(label);
    await expect(async () => {
      await pick("kitchen");
      await expect(page).toHaveURL(admin("/stock?show=kitchen"), { timeout: 1_000 });
    }).toPass();
    await expect(page.getByRole("combobox", { name: "Level" })).toContainText("All levels (1)");
    await pick("all");
    await expect(page).toHaveURL(admin("/stock"));
    const line = (side: string) =>
      page
        .getByRole("row")
        .filter({ has: page.getByRole("button", { name: "Bottled Water", exact: true }) })
        .filter({ has: page.getByRole("cell", { name: side, exact: true }) });
    await find("stock", "Bottled Water");
    await expect(line("Kitchen")).toHaveCount(1);
    const store = await line("Store").textContent();

    // Received in the Kitchen: the Store's count of the same drink does not move.
    await page.getByRole("button", { name: "Receive items" }).click();
    const panel = page.getByRole("dialog", { name: "Receive items" });
    await panel.getByRole("radio", { name: "Kitchen" }).click();
    await panel.getByRole("combobox", { name: "Supplier" }).selectOption({ label: supplier });
    await panel.getByText("No invoice came").click();
    await panel.getByRole("combobox", { name: "Add an item" }).fill("Bottled Water");
    await page.keyboard.press("Enter");
    await panel.getByLabel(/^Quantity, Bottled Water/).fill("7");
    await panel.getByLabel("Note").fill(note);
    await panel.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByText(`Delivery from ${supplier} received.`)).toBeVisible();
    await expect(line("Kitchen")).toContainText(String(Number(before ?? 0) + 7));
    expect(await line("Store").textContent()).toBe(store);
    await expect(panel).toHaveCount(0);

    // Its history: both together, then each alone, on every kind of change.
    await page.getByRole("button", { name: "History" }).click();
    await expect(page).toHaveURL(admin("/stock?history=all"));
    const history = page.getByRole("dialog", { name: "Stock history" });
    const choose = (label: string) => history.getByRole("combobox", { name: "Kitchen or Store" }).selectOption(label);
    const received = history.getByRole("row").filter({ hasText: "Bottled Water" }).filter({ hasText: supplier });
    await expect(received).toContainText("Kitchen");
    await expect(history.getByRole("row").filter({ hasText: name }).first()).toContainText("Store");
    await choose("store");
    await expect(page).toHaveURL(admin("/stock?show=store&history=all"));
    await expect(received).toHaveCount(0);
    await history.getByRole("combobox", { name: "Kind of change" }).selectOption("received");
    await expect(page).toHaveURL(admin("/stock?show=store&history=received"));
    await expect(history.getByRole("row").filter({ hasText: name }).first()).toBeVisible();
    await choose("kitchen");
    await expect(page).toHaveURL(admin("/stock?show=kitchen&history=received"));
    await expect(received).toContainText("+7");
    await expect(history.getByRole("row").filter({ hasText: name })).toHaveCount(0);

    // Old links still arrive, on the division and the kind.
    await page.goto(admin("/kitchen/stock/history?show=received"));
    await expect(page).toHaveURL(admin("/stock?show=kitchen&history=received"));
    expect((await page.goto(admin("/kitchen/stock/bogus")))?.status()).toBe(404);
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [role.rows[0].id]);
    // Tracking off first: the database gives an item that tracks stock a place whenever it has none.
    await mode(water.mode);
    await sql(`update public.offering_locations set inventory_location_id = $2 where offering_id = $1`, [
      water.id,
      water.kept,
    ]);
    // Movements are append-only (a trigger): this test's go as admin-stock.spec removes its own.
    const uuid = /^[0-9a-f-]{36}$/;
    if (uuid.test(water.place) && uuid.test(water.variant)) {
      await sql(`begin;
        set local session_replication_role = replica;
        delete from public.stock_delivery_lines where movement_id in (
          select id from public.inventory_movements
          where inventory_location_id = '${water.place}' and variant_id = '${water.variant}' and created_at >= '${since}');
        delete from public.inventory_movements
        where inventory_location_id = '${water.place}' and variant_id = '${water.variant}' and created_at >= '${since}';
        commit;`);
      if (before === undefined) {
        await sql(`delete from public.inventory_levels where inventory_location_id = $1 and variant_id = $2`, [
          water.place,
          water.variant,
        ]);
      } else {
        await sql(
          `update public.inventory_levels set on_hand = $3 where inventory_location_id = $1 and variant_id = $2`,
          [water.place, water.variant, before],
        );
      }
    }
  }
});

test("Products lists the Kitchen and the Store together, and asks whose a new one is (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  try {
    await page.goto(admin("/products"));
    const sides = page.getByRole("combobox", { name: "Kitchen or Store" });
    const pick = (label: "all" | "kitchen" | "store") => sides.selectOption(label);
    const table = page.getByRole("table");
    const water = (side: string) =>
      table
        .getByRole("row")
        .filter({ has: page.getByRole("link", { name: "Bottled Water", exact: true }) })
        .filter({ has: page.getByRole("cell", { name: side, exact: true }) });
    await find("products", "Jollof Rice");
    // Sold by both: a row, and a price, for each.
    const search = await find("products", "Bottled Water");
    await expect(water("Kitchen")).toHaveCount(1);
    await expect(water("Store")).toHaveCount(1);
    await search.fill("");

    // One side: its rows, its categories, and New product goes straight to its form.
    await expect(async () => {
      await pick("store");
      await expect(page).toHaveURL(admin("/products?show=store"), { timeout: 1_000 });
    }).toPass();
    await expect(table).not.toContainText("Jollof Rice");
    const categories = page.getByRole("combobox", { name: "Category" });
    await expect(categories.locator("optgroup")).toHaveCount(0);
    await expect(categories).not.toContainText("Sides");
    await page.getByRole("button", { name: "New product" }).click();
    await expect(page).toHaveURL(admin("/products/new?show=store&for=store"));
    await expect(page.getByText("Store product", { exact: true })).toBeVisible();
    // Cancel returns to the choice.
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page).toHaveURL(admin("/products?show=store"));

    // Both: the menu asks.
    await pick("all");
    await expect(page).toHaveURL(admin("/products"));
    await expect(categories.locator("optgroup")).toHaveCount(2);
    await page.getByRole("button", { name: "New product" }).click();
    await page.getByRole("menuitem", { name: "Kitchen dish" }).click();
    await expect(page).toHaveURL(admin("/products/new?for=kitchen"));
    await expect(page.getByLabel("Prep time")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    // Each row opens its own side's product.
    await find("products", "Bottled Water");
    await water("Store").getByRole("link").click();
    await expect(page.getByText("Store product", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Prep time")).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await find("products", "Bottled Water");
    await water("Kitchen").getByRole("link").click();
    await expect(page.getByText("Kitchen dish", { exact: true })).toBeVisible();
    const id = page.url().split("/").at(-1)!;
    // Old links still arrive.
    await page.goto(admin(`/kitchen/products/${id}`));
    await expect(page).toHaveURL(admin(`/products/${id}?show=kitchen`));
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
    await page.goto(admin("/store/products/new"));
    await expect(page).toHaveURL(admin("/products/new?show=store&for=store"));
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("Promotions is one list, and a new one is made for the Kitchen or the Store (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  const code = `BOTH${run.toString(36)}`.toUpperCase().slice(0, 20);
  try {
    // Old links arrive on the one list, on their tab.
    await page.goto(admin("/kitchen/promotions?tab=codes"));
    await expect(page).toHaveURL(admin("/promotions?tab=codes"));
    await expect(page.getByRole("radio", { name: /^Promo codes/ })).toHaveAttribute("aria-checked", "true");
    // No Kitchen / Store choice on the page itself.
    await expect(page.getByRole("combobox", { name: "Kitchen or Store" })).toHaveCount(0);

    // Its panel asks, and what it applies to follows.
    const offer = page.getByRole("dialog", { name: "New offer" });
    await expect(async () => {
      await page.getByRole("radio", { name: /^Offers/ }).click();
      await page.getByRole("button", { name: "New offer" }).click();
      await expect(offer).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const side = offer.getByRole("radiogroup", { name: "Kitchen or Store" });
    await expect(side.getByRole("radio", { name: "Kitchen" })).toBeChecked();
    await offer.getByRole("radio", { name: "Dishes", exact: true }).click();
    await expect(offer.getByRole("checkbox", { name: "Jollof Rice", exact: true })).toBeVisible();
    await side.getByRole("radio", { name: "Store" }).click();
    await expect(offer.getByRole("radio", { name: "Products", exact: true })).toBeChecked();
    await expect(offer.getByRole("checkbox", { name: "Evasda Tom Brown" }).first()).toBeVisible();
    await expect(offer.getByRole("checkbox", { name: "Jollof Rice", exact: true })).toHaveCount(0);
    await offer.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("radio", { name: /^Promo codes/ }).click();
    await page.getByRole("button", { name: "New code" }).click();
    const panel = page.getByRole("dialog", { name: "New promo code" });
    await panel.getByRole("radio", { name: "Store" }).click();
    await panel.getByRole("textbox", { name: "Code", exact: true }).fill(code);
    await panel.getByLabel("Percent off").fill("5");
    await panel.getByRole("button", { name: "Create code" }).click();
    await expect(page.getByText(`${code} was created for the Store.`)).toBeVisible();
    const row = page.getByRole("row").filter({ hasText: code });
    await expect(row.getByRole("cell", { name: "Store", exact: true })).toBeVisible();
    const saved = await sql(
      "select d.code from public.promo_codes c join public.divisions d on d.id = c.division_id where c.code = $1",
      [code],
    );
    expect(saved.rows).toEqual([{ code: "store" }]);

    // Once made, it stays the Store's: the panel says so and offers no choice.
    await row.getByText(code).click();
    const made = page.getByRole("dialog", { name: code });
    await expect(made.getByText("Store", { exact: true })).toBeVisible();
    await expect(made.getByRole("radiogroup", { name: "Kitchen or Store" })).toHaveCount(0);
    await made.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await sql("delete from public.promo_codes where code = $1", [code]);
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("Staff is one list with a Kitchen or Store filter, not a switch (ADR-093)", async () => {
  // One division: nothing to filter.
  await page.goto(admin("/staff"));
  const table = page.getByRole("table", { name: "Staff" });
  await expect(table).toContainText("Yaw Store");
  const filter = page.getByRole("combobox", { name: "Kitchen or Store" });
  await expect(filter).toHaveCount(0);
  // The Store manager runs the Kitchen too, for the rest of this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  try {
    await page.goto(admin("/staff"));
    await expect(filter.locator("option")).toHaveText(["All staff", "Kitchen", "Store"]);
    await expect(filter).toHaveValue("all");
    await expect(table).toContainText("Yaw Store");
    await expect(table).toContainText("Kwame Kitchen");
    const places = () =>
      table
        .locator("th")
        .evaluateAll((cells) => cells.map((th) => [th.getBoundingClientRect().x, th.getBoundingClientRect().width]));
    const before = await places();
    await expect(async () => {
      await filter.selectOption("kitchen");
      await expect(page).toHaveURL(admin("/staff?show=kitchen"), { timeout: 3_000 });
    }).toPass();
    await expect(table).not.toContainText("Yaw Store");
    await expect(table).toContainText("Kwame Kitchen");
    expect(await places()).toEqual(before);
    await filter.selectOption("store");
    await expect(page).toHaveURL(admin("/staff?show=store"));
    await expect(table).not.toContainText("Kwame Kitchen");
    await expect(table).toContainText("Yaw Store");
    expect(await places()).toEqual(before);
    // It stays with the search, and Clear ends both.
    await page.getByRole("searchbox", { name: "Search staff" }).fill("kwame");
    await expect(page).toHaveURL(admin("/staff?show=store&q=kwame"));
    await expect(page.getByText("Nobody matches")).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page).toHaveURL(admin("/staff"));
    await expect(table).toContainText("Kwame Kitchen");
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("Categories lists both sides, with All first (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  const category = `Test both ${run.toString(36)}`;
  // A name from each side that nothing on the other side has in it.
  const nameOf = async (side: "kitchen" | "store"): Promise<string> =>
    (
      await sql(
        `select c.name from public.categories c join public.divisions d on d.id = c.division_id
         where d.code = $1 and c.archived_at is null and not exists (
           select 1 from public.categories o where o.division_id <> c.division_id and o.archived_at is null
             and position(lower(c.name) in lower(o.name)) > 0)
         order by length(c.name) desc limit 1`,
        [side],
      )
    ).rows[0].name;
  const [dishes, groceries] = [await nameOf("kitchen"), await nameOf("store")];
  try {
    await page.goto(admin("/categories"));
    const filter = page.getByRole("combobox", { name: "Kitchen or Store" });
    const table = page.getByRole("table", { name: "Categories" });
    await expect(filter.locator("option")).toHaveText(["All categories", "Kitchen", "Store"]);
    await expect(filter).toHaveValue("all");
    await expect(table).toContainText(dishes);
    await expect(table).toContainText(groceries);
    // Each side keeps its own order: the Store's first one cannot move up into the Kitchen's.
    const store = table.getByRole("row").filter({ has: page.getByRole("cell", { name: "Store", exact: true }) });
    await expect(store.first().getByRole("button", { name: /^Move .* up$/ })).toBeDisabled();
    if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/categories-all.png` });

    // A new one says whose it is, and goes there.
    await expect(async () => {
      await page.getByRole("button", { name: "New category" }).click();
      await expect(page.getByRole("menuitem", { name: "Store category" })).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.getByRole("menuitem", { name: "Store category" }).click();
    const panel = page.getByRole("dialog", { name: "New category" });
    await panel.getByPlaceholder("e.g. Rice & grains").fill(category);
    await panel.getByRole("button", { name: "Create category" }).click();
    const row = table.getByRole("row").filter({ hasText: category });
    await expect(row.getByRole("cell", { name: "Store", exact: true })).toBeVisible();
    await row.getByRole("button", { name: `Move ${category} up` }).click();
    await expect(table.getByRole("row").nth(-2)).toContainText(category);

    await filter.selectOption("kitchen");
    await expect(page).toHaveURL(admin("/categories?show=kitchen"));
    await expect(table).not.toContainText(groceries);
    await filter.selectOption("store");
    await expect(table).not.toContainText(dishes);
    await expect(table).toContainText(groceries);
    await page.reload();
    await expect(filter).toHaveValue("store");
    await expect(table).not.toContainText(dishes);
  } finally {
    await sql("update public.categories set archived_at = now() where name = $1 and archived_at is null", [category]);
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("settings pages have a Kitchen or Store dropdown, and the sidebar keeps the side last used (ADR-093)", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  try {
    const side = page.getByRole("combobox", { name: "Kitchen or Store" });
    const rail = page.getByRole("navigation", { name: "Admin" });
    const main = page.getByRole("main");
    const pages: [string, string, string, RegExp, RegExp][] = [
      ["Location", "Opening hours", "hours", /Weekly hours/, /Weekly hours/],
      ["Location", "Ordering", "ordering", /Kitchen location/, /Store location/],
    ];
    for (const [, name, path, kitchen, store] of pages) {
      await page.goto(admin(`/kitchen/${path}`));
      await expect(page.getByRole("banner").getByRole("link", { name: "Store", exact: true })).toHaveCount(0);
      await expect(main.getByText(kitchen).first()).toBeVisible();
      await expect(side).toHaveValue("kitchen");
      const link = rail.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("aria-current", "page");
      // Chosen on the page: the dropdown stays where it is, and the sidebar still marks the page.
      const before = await side.boundingBox();
      await side.selectOption("store");
      await expect(page).toHaveURL(admin(`/store/${path}`));
      await expect(main.getByText(store).first()).toBeVisible();
      await expect(side).toHaveValue("store");
      await expect(link).toHaveAttribute("aria-current", "page");
      expect(await side.boundingBox()).toEqual(before);
    }

    // The side last used stays, through pages of neither and a full reload.
    const hours = rail.getByRole("link", { name: "Opening hours", exact: true });
    await expect(hours).toHaveAttribute("href", "/store/hours");
    await rail.getByRole("button", { name: "Catalogue" }).click();
    await expect(rail.getByRole("link", { name: "Options & extras" })).toHaveAttribute("href", "/kitchen/options");
    await rail.getByRole("link", { name: /^Dashboard/ }).click();
    await expect(page).toHaveURL(admin("/"));
    await page.reload();
    await rail.getByRole("button", { name: "Location" }).click();
    await expect(hours).toHaveAttribute("href", "/store/hours");

    // Unsaved changes are not lost without asking.
    await page.goto(admin("/kitchen/ordering"));
    const prep = page.getByLabel("Prep to");
    await expect(async () => {
      await prep.fill("77");
      await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await side.selectOption("store");
    const ask = page.getByRole("dialog", { name: "Leave without saving?" });
    await ask.getByRole("button", { name: "Stay" }).click();
    await expect(ask).toBeHidden();
    await expect(page).toHaveURL(admin("/kitchen/ordering"));
    await expect(prep).toHaveValue("77");
    await expect(side).toHaveValue("kitchen");
    await side.selectOption("store");
    await ask.getByRole("button", { name: "Leave" }).click();
    await expect(page).toHaveURL(admin("/store/ordering"));
    await expect(prep).not.toHaveValue("77");

    // The two sites are in the account menu only, and notifications behind the bell (owner request).
    await expect(rail.getByRole("link", { name: /^View / })).toHaveCount(0);
    await expect(rail.getByText("Notifications")).toHaveCount(0);
    await page.getByRole("button", { name: /^Account: / }).click();
    await expect(page.getByRole("menuitem", { name: /^View / })).toHaveText(["View Kitchen site", "View Store site"]);
    await page.keyboard.press("Escape");
    const bell = page.getByRole("button", { name: /^Notifications/ });
    const notices = page.getByRole("region", { name: "Notifications" });
    await bell.click();
    await expect(notices).toBeVisible();
    // The Dashboard's Needs attention, as lines or All clear (ADR-131); never "Coming soon".
    await expect(notices.getByText("Coming soon")).toHaveCount(0);
    await expect(notices.getByRole("link").first().or(notices.getByText("All clear"))).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notices).toBeHidden();
    await expect(bell).toBeFocused();
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});

test("the admin, and nobody else, says where customers pay with Zelle", async ({ browser }) => {
  await page.goto(admin("/platform"));
  await expect(page.getByRole("heading", { name: "Zelle code" })).toHaveCount(0);

  const draw = await browser.newPage();
  const picture = async (width: number, height: number) => {
    await draw.setContent(
      `<body style="margin:0;background:white"><svg style="display:block" width="${width}" height="${height}" viewBox="-2 -2 33 33" preserveAspectRatio="none">${Array.from(
        { length: 841 },
        (_, n) =>
          n === 0 || n === 840 || (n * n + n * 7) % 5 < 2
            ? `<rect x="${n % 29}" y="${Math.floor(n / 29)}" width="1" height="1"/>`
            : "",
      ).join("")}</svg></body>`,
    );
    return { name: "code.png", mimeType: "image/png", buffer: await draw.locator("svg").screenshot() };
  };
  const { rows: kept } = await sql("select * from public.location_pay_codes where app = 'Zelle'");
  const { rows: role } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select s.id, r.id from public.staff_members s, public.roles r
     where s.username = 'smanager' and r.key = 'platform_admin' returning id`,
  );
  try {
    await sql("delete from public.location_pay_codes where app = 'Zelle'");
    await page.goto(admin("/platform"));
    const card = page.getByRole("region", { name: "Zelle code" });
    const file = card.locator('input[type="file"]');
    await expect(card.getByRole("button", { name: "Upload" })).toBeEnabled();
    await expect(card.getByRole("button", { name: "Remove" })).toHaveCount(0);

    // A whole screenshot of the bank's app is not a code.
    await expect(async () => {
      await file.setInputFiles(await picture(400, 800));
      await expect(page.getByText("Crop the picture to the square code alone.")).toBeVisible({ timeout: 5_000 });
    }).toPass();
    await file.setInputFiles(await picture(400, 400));
    await expect(page.getByText("Zelle code saved.")).toBeVisible();
    const shown = card.getByRole("img", { name: "The shop's Zelle code" });
    await expect(shown).toBeVisible();
    // Its plain border is cut off, and it stays sharp.
    const size = await shown.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]);
    for (const side of size) expect(Math.abs(side - (400 * 29) / 33)).toBeLessThan(4);
    if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/customer-0-admin.png` });
    await card.getByRole("button", { name: "Remove" }).click();
    await expect(card.getByRole("button", { name: "Upload" })).toBeVisible();
    expect((await sql("select 1 from public.location_pay_codes where app = 'Zelle'")).rowCount).toBe(0);
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [role[0].id]);
    await sql("delete from public.location_pay_codes where app = 'Zelle'");
    for (const row of kept) {
      await sql("insert into public.location_pay_codes values ($1, $2, $3, $4, $5)", [
        row.location_id,
        row.app,
        row.image,
        row.updated_at,
        row.updated_by_staff_id,
      ]);
    }
    await draw.close();
  }
});

test("the admin chooses the color of Admin, tries it first, and the logo stays red (ADR-118)", async () => {
  const { rows: kept } = await sql("select admin_color from public.platform_settings");
  const { rows: role } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select s.id, r.id from public.staff_members s, public.roles r
     where s.username = 'smanager' and r.key = 'platform_admin' returning id`,
  );
  const saved = async () => (await sql("select admin_color from public.platform_settings")).rows[0].admin_color;
  const BLUE = "rgb(29, 79, 196)";
  const RED = "rgb(177, 17, 17)";
  try {
    await sql("update public.platform_settings set admin_color = 'red'");
    await page.goto(admin("/platform"));
    const colors = page.getByRole("radiogroup", { name: "Color" });
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(colors.getByRole("radio")).toHaveCount(8);
    await expect(colors.getByRole("radio", { name: "Red" })).toBeChecked();

    // The whole page shows it at once; nothing is saved yet.
    await expect(async () => {
      await colors.getByRole("radio", { name: "Blue" }).check();
      await expect(save).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await expect(save).toHaveCSS("background-color", BLUE);
    await expect(page.getByRole("banner").getByText("Makola", { exact: true })).toHaveCSS("color", RED);
    expect(await saved()).toBe("red");

    // Leaving without saving puts the old color back.
    await page.getByRole("link", { name: "Audit log" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
    await expect(page.locator("[data-admin-color]").first()).toHaveAttribute("data-admin-color", "red");

    await page.goto(admin("/platform"));
    await expect(async () => {
      await colors.getByRole("radio", { name: "Blue" }).check();
      await expect(save).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await save.click();
    await expect(page.getByText("Settings saved.")).toBeVisible();
    expect(await saved()).toBe("blue");
    await page.goto(admin("/orders"));
    await expect(page.locator("[data-admin-color]").first()).toHaveAttribute("data-admin-color", "blue");

    // A side panel takes the color too.
    await page.goto(admin("/assets/setup"));
    const panel = page.getByRole("dialog");
    await expect(async () => {
      await page.getByRole("button", { name: "New place" }).click();
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const main = await panel.evaluate((el) => getComputedStyle(el).getPropertyValue("--a-primary").trim());
    expect(main).toBe("#1d4fc4");
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [role[0].id]);
    await sql("update public.platform_settings set admin_color = $1", [kept[0].admin_color]);
  }
});
