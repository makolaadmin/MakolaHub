import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * The Store in Makola Admin (M5.1, ADR-083): a Store manager (`smanager`, two-step
 * sign-in, used by this spec only) runs products, stock, orders, hours, ordering,
 * promotions and reports without seeing the Kitchen, and the reverse.
 */

test.describe.configure({ mode: "serial" });

let page: Page;
const run = Date.now();
const name = `Test rice ${run.toString(36)}`;
const barcodes = [String(run), String(run + 1)] as const;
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
  await signInStaff(page, "admin", "smanager", "/store/products");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/store/products"));
});

test.afterAll(async () => {
  await page.close();
});

test("a Store manager sees the Store only", async () => {
  const table = page.getByRole("table", { name: "Store products" });
  await expect(table).toContainText("Evasda Tom Brown");
  await expect(table).not.toContainText("Jollof Rice");
  await expect(table.getByRole("columnheader", { name: "Prep time" })).toHaveCount(0);
  const rail = page.getByRole("navigation", { name: "Admin" });
  await expect(rail.getByRole("link", { name: "Categories" })).toHaveAttribute("href", "/store/categories");
  await expect(rail).not.toContainText("Options & extras");
  // They manage no devices (ADR-091).
  await expect(rail).not.toContainText("Devices");
  // One division: no Kitchen / Store switch.
  await expect(page.getByRole("navigation", { name: "Division" })).toHaveCount(0);
  for (const path of ["/kitchen/products", "/kitchen/orders", "/kitchen/stock", "/devices"]) {
    await page.goto(admin(path));
    await expect(page.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  }
});

test("a Kitchen product does not open in the Store", async () => {
  const { rows } = await sql(
    `select o.id from public.division_offerings o join public.divisions d on d.id = o.division_id
     where d.code = 'kitchen' limit 1`,
  );
  await page.goto(admin(`/store/products/${rows[0].id}`));
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
});

test("a grocery product has packs with barcodes; a refused save keeps what was typed", async () => {
  await page.goto(admin("/store/products"));
  await expect(async () => {
    await page.getByRole("button", { name: "New product" }).click();
    await expect(page).toHaveURL(admin("/store/products/new"), { timeout: 2_000 });
  }).toPass();
  await expect(page.getByLabel("Prep time")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Options & extras" })).toHaveCount(0);
  // Groceries are counted, and most are exempt.
  await expect(page.getByRole("combobox", { name: "Stock" })).toHaveValue("tracked");
  await expect(page.getByRole("combobox", { name: "Tax" }).locator("option:checked")).toContainText(/grocer/i);

  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Add pack" }).click();
  const pack = page.getByRole("textbox", { name: "Pack" });
  await pack.nth(0).fill("5 lb bag");
  await pack.nth(1).fill("10 lb bag");
  await page.getByRole("textbox", { name: "Price" }).nth(0).fill("8.99");
  await page.getByRole("textbox", { name: "Price" }).nth(1).fill("15.49");
  await page.getByRole("textbox", { name: "Barcode" }).nth(0).fill(barcodes[0]);
  // A scanner ends with Enter, which must not save the form.
  await page.getByRole("textbox", { name: "Barcode" }).nth(0).press("Enter");
  await page.getByRole("textbox", { name: "Barcode" }).nth(1).fill(barcodes[0]);
  await page.getByRole("textbox", { name: "SKU" }).nth(0).fill(`RICE-${run}`);
  // The same rice, loose: priced per lb and sold at the till only (ADR-089).
  await page.getByRole("button", { name: "Add pack" }).click();
  await page.getByRole("combobox", { name: "Per" }).nth(2).selectOption("lb");
  await expect(pack.nth(2)).toHaveValue("Per lb");
  await page.getByRole("textbox", { name: "Price" }).nth(2).fill("1.79");
  await expect(page.getByText("Sold by weight at the till only")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveCount(0);

  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page.getByText("Another product already has that barcode.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(name);

  await page.getByRole("textbox", { name: "Barcode" }).nth(1).fill(barcodes[1]);
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/store\/products\?created=[0-9a-f-]{36}$/);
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
  await expect(page).toHaveURL(/\/store\/products\?saved=/);
});

test("its stock is received in the Store", async () => {
  await page.goto(admin("/store/stock"));
  const row = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "5 lb bag" });
  const panel = page.getByRole("dialog");
  await expect(async () => {
    await row.getByRole("button").first().click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel
    .getByLabel(/How many|Quantity|Received/)
    .first()
    .fill("24");
  await panel
    .getByRole("button", { name: /^Receive/ })
    .last()
    .click();
  await expect(row).toContainText("24");
  // The old address of Receiving opens its tab of Stock history (ADR-092).
  await page.goto(admin("/store/stock/received"));
  await expect(page).toHaveURL(admin("/store/stock/history?show=received"));
  await expect(page.getByText("Stock changes at the Store, newest first")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("+24");
});

test("loose stock is received by weight", async () => {
  await page.goto(admin("/store/stock"));
  const row = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "Per lb" });
  await expect(row).toContainText("0 lb");
  const panel = page.getByRole("dialog");
  await expect(async () => {
    await row.getByRole("button").first().click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByLabel("Weight received (lb)").fill("12.35");
  await panel
    .getByRole("button", { name: /^Receive/ })
    .last()
    .click();
  await expect(row).toContainText("12.35 lb");
  await expect(page.getByText(`12.35 lb ${name} (Per lb) received.`)).toBeVisible();
});

test("Stock history: every tab stays on its own menu link", async () => {
  await page.goto(admin("/store/stock"));
  const menu = page.getByRole("navigation", { name: "Admin" });
  for (const gone of ["Receiving", "Adjustments", "Stock counts"]) {
    await expect(menu.getByRole("link", { name: gone, exact: true })).toHaveCount(0);
  }
  await menu.getByRole("link", { name: "Stock history" }).click();
  const weighed = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "Per lb" });
  // All is first, and a weight says its unit.
  await expect(weighed).toContainText("+12.35 lb");
  const tabs = page.getByRole("navigation", { name: "Kind of change" });
  for (const tab of ["Received", "Adjustments", "Counts", "Sales", "All"]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Stock history" })).toBeVisible();
    await expect(menu.locator('[aria-current="page"]')).toHaveText("Stock history");
  }
});

test("a shared product keeps its own price in each division", async () => {
  const [kitchen, store] = [await priceOf("kitchen"), await priceOf("store")];
  const setPrice = async (text: string) => {
    await page.goto(admin("/store/products"));
    await page.getByRole("link", { name: "Bottled Water", exact: true }).click();
    await page.getByRole("textbox", { name: "Price" }).fill(text);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/store\/products\?saved=/);
  };
  await setPrice("1.37");
  expect(await priceOf("store")).toEqual(expect.anything());
  expect(Number(await priceOf("store"))).toBe(137);
  expect(await priceOf("kitchen")).toEqual(kitchen);
  await setPrice((Number(store) / 100).toFixed(2));

  // Its name is the Kitchen's too: a Store manager alone cannot change it.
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
  await page.goto(admin("/store/orders"));
  await page.getByLabel("Status", { exact: true }).selectOption("all");
  const row = page.getByRole("row").filter({ hasText: customer });
  await expect(row).toContainText("Evasda Tom Brown");
  await row.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/store\/orders\/[0-9a-f-]{36}$/);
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
  await signInStaff(kitchen, "admin", "kstaff", "/kitchen/orders");
  await expect(kitchen.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
  await expect(kitchen.getByRole("main")).not.toContainText(customer);
  expect((await kitchen.goto(admin(`/kitchen/orders/${group}`)))?.status()).toBe(404);
  await kitchen.close();
});

test("the other Store pages open with the Store's own words", async () => {
  const pages: [string, RegExp][] = [
    ["/store/orders", /Orders/],
    ["/store/categories", /in the Store/],
    ["/store/hours", /Business/],
    ["/store/ordering", /Where the Store sells/],
    ["/store/promotions", /Promotions/],
    ["/store/reports", /Store sales, counted/],
    ["/store/stock/history", /Stock changes at the Store/],
  ];
  for (const [path, text] of pages) {
    await page.goto(admin(path));
    const main = page.getByRole("main");
    await expect(main.getByText(text).first()).toBeVisible();
    // Ordering names it once: the till setting both share.
    if (path !== "/store/ordering") await expect(main).not.toContainText("Kitchen");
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
  await row.getByRole("button", { name: `Actions for ${category}` }).click();
  await page.getByRole("menuitem", { name: /^Archive/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
  await expect(row).toHaveCount(0);

  await page.goto(admin(`/store/products?q=${encodeURIComponent(name)}`));
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("table", { name: "Store products" })).toHaveCount(0);
});

test("Kitchen staff cannot open the Store", async ({ browser }) => {
  const other = await browser.newPage();
  await signInStaff(other, "admin", "kstaff", "/store/products");
  await expect(other.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await other.close();
});

test("pages both divisions share keep the division last used", async () => {
  // The Store manager runs the Kitchen too, for this test only.
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
  );
  try {
    const current = page.getByRole("navigation", { name: "Division" }).locator("[aria-current]");
    const rail = page.getByRole("navigation", { name: "Admin" });
    const dashboard = async () => {
      await rail.getByRole("link", { name: /^Dashboard/ }).click();
      await expect(page).toHaveURL(admin("/"));
    };
    await page.goto(admin("/store/products"));
    await expect(current).toHaveText("Store");

    // Chosen in the switch, without a reload.
    await page.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "Kitchen" }).click();
    await expect(page).toHaveURL(admin("/kitchen/products"));
    await dashboard();
    await expect(current).toHaveText("Kitchen");
    await expect(rail.getByRole("link", { name: "Orders", exact: true })).toHaveAttribute("href", "/kitchen/orders");
    await expect(page.getByRole("search")).toHaveAttribute("action", "/kitchen/products");

    // Reached by a link, then after a full reload.
    await page.goto(admin("/store/orders"));
    await dashboard();
    await expect(current).toHaveText("Store");
    await page.reload();
    await expect(current).toHaveText("Store");

    // A shared page stays open and changes division at once.
    await page.goto(admin("/customers"));
    await expect(async () => {
      await page.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "Kitchen" }).click();
      await expect(current).toHaveText("Kitchen", { timeout: 1_000 });
    }).toPass();
    await expect(page).toHaveURL(admin("/customers"));
    await dashboard();
    await expect(current).toHaveText("Kitchen");
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
});
