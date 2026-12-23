import { expect, test, type Page } from "@playwright/test";
import { sql } from "./auth-helpers";
import { FIXED_TIME, IS_LOCAL, origin } from "./env";

/** The Store's customer site (M5.2, ADR-084): the Kitchen's frame with the Store's own products. */

const store = origin("store");
const sidebar = (page: Page) => page.getByRole("navigation", { name: "Shop" });
const groceries = (page: Page) => page.getByRole("region", { name: "Groceries" });

/** The hash is applied in the browser, so the pressed category says the page listens to taps. */
async function openCategory(page: Page, slug: string, name: string) {
  await page.goto(`${store}/#${slug}`);
  await expect(sidebar(page).getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
});

test("the home shows the Store's products only, and a landing link opens its category", async ({ page }) => {
  await page.goto(`${store}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(groceries(page)).toContainText("Peace Chin Chin");
  await expect(groceries(page)).not.toContainText("Jollof Rice");
  await expect(page.getByRole("link", { name: "Restaurant" })).toHaveAttribute("href", `${origin("kitchen")}/`);

  await openCategory(page, "snacks", "Snacks");
  await expect(groceries(page)).toContainText("Peace Chin Chin");
  await expect(groceries(page)).not.toContainText("Bottled Water");
});

test("search looks through the whole shop, whatever category is open", async ({ page }) => {
  await openCategory(page, "snacks", "Snacks");
  const search = page.getByRole("searchbox", { name: "Search groceries" });
  await search.fill("water");
  await expect(groceries(page)).toContainText("Bottled Water");
  await expect(groceries(page)).not.toContainText("Peace Chin Chin");
  await search.fill("zzzz");
  await expect(groceries(page)).toContainText("No groceries match.");
});

test("a grocery item goes in the shared cart, which the landing page shows", async ({ page }) => {
  await openCategory(page, "snacks", "Snacks");
  await groceries(page).getByRole("button", { name: "Add Peace Chin Chin" }).click();
  await expect(page.getByText("Order Cart (1)")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /^Checkout/ })).toContainText("$3.99");

  await page.goto(`${origin(null)}/`);
  const cart = page.getByRole("banner").getByTestId("cart-button");
  await expect(cart).toHaveAccessibleName("Cart $3.99, 1 item");
  await cart.click();
  await expect(
    page.getByRole("dialog", { name: "Your cart" }).getByRole("region", { name: "Makola Store" }),
  ).toContainText("Peace Chin Chin");
});

test("dishes and groceries go to the one checkout from the Store", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#drinks`);
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expect(page.getByText("Order Cart (1)")).toBeVisible({ timeout: 15_000 });

  await openCategory(page, "drinks", "Drinks");
  await groceries(page).getByRole("button", { name: "Add Bottled Water" }).click();
  await expect(page.getByText("Order Cart (2)")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /^Checkout/ }).click();
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
});

test("an item sold by weight is shown for the store only and cannot be added", async ({ page }) => {
  await openCategory(page, "meat-fish", "Meat & fish");
  await expect(groceries(page)).toContainText("In store only");
  await expect(groceries(page)).toContainText("/ lb");
  await expect(groceries(page).getByRole("button", { name: "Add Goat Meat" })).toHaveCount(0);
  await groceries(page)
    .getByRole("button", { name: /Goat Meat \$/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Goat Meat" });
  await expect(dialog).toContainText("in store only");
  await expect(dialog.getByRole("button", { name: /^Add/ })).toHaveCount(0);

  // The server refuses it too, whatever the page sends.
  const { rows } = await sql(
    `select o.id as offering, v.id as variant from public.division_offerings o
     join public.divisions d on d.id = o.division_id and d.code = 'store'
     join public.products p on p.id = o.product_id and p.slug = 'goat-meat'
     join public.product_variants v on v.product_id = p.id`,
  );
  const status = await page.evaluate(
    async ([offeringId, variantId]) =>
      (
        await fetch("/api/cart", {
          method: "POST",
          headers: { "content-type": "application/json", "x-makola-client": "web" },
          body: JSON.stringify({ action: "add", offeringId, variantId, quantity: 1, modifierIds: [] }),
        })
      ).status,
    [rows[0].offering, rows[0].variant],
  );
  expect(status).toBe(422);
});

test("a product link opens the shop with that product; an unknown one is not found", async ({ page }) => {
  await page.goto(`${store}/products/chin-chin`);
  await expect(page).toHaveTitle(/^Peace Chin Chin/);
  const dialog = page.getByRole("dialog", { name: "Peace Chin Chin" });
  await dialog.getByRole("button", { name: /^Add to Cart/ }).click();
  await expect(page.getByText("Order Cart (1)")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(`${store}/`);

  expect((await page.goto(`${store}/products/no-such-thing`))?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("That's not on our shelves.");
});

test("the landing page's search finds groceries", async ({ page }) => {
  const { items } = (await (await page.request.get(`${origin(null)}/api/search`)).json()) as {
    items: { name: string; href: string; price: string }[];
  };
  expect(items.find((i) => i.name === "Peace Chin Chin")?.href).toBe(`${store}/products/chin-chin`);
  expect(items.find((i) => i.name === "Goat Meat")?.price).toMatch(/\/ lb$/);
});

test("the account pages keep the Store's frame", async ({ page }) => {
  await page.goto(`${store}/sign-in`);
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(sidebar(page).getByRole("link", { name: "Snacks" })).toHaveAttribute("href", "/#snacks");
});

test("low stock shows how many are left and the cart stops there; none left is sold out", async ({ page }) => {
  test.skip(!IS_LOCAL, "sets stock in the local database");
  // This spec's own product: no other spec counts it.
  const level = `where variant_id = (select v.id from public.product_variants v
    join public.products p on p.id = v.product_id and p.slug = 'roasted-peanuts')`;
  const before = (await sql(`select inventory_location_id, on_hand from public.inventory_levels ${level}`)).rows;
  expect(before).toHaveLength(1);
  try {
    await sql(`update public.inventory_levels set on_hand = 2 ${level}`);
    await openCategory(page, "pantry", "African pantry");
    await expect(groceries(page)).toContainText("Only 2 left");
    const add = groceries(page).getByRole("button", { name: /^Add .*Peanuts/ });
    await add.click();
    await expect(page.getByText("Order Cart (1)")).toBeVisible({ timeout: 15_000 });
    await add.click();
    await expect(page.getByText("Order Cart (2)")).toBeVisible({ timeout: 15_000 });
    await add.click();
    await expect(page.getByText("Only 2 left.", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Order Cart (2)")).toBeVisible();

    await sql(`update public.inventory_levels set on_hand = 0 ${level}`);
    await page.reload();
    await expect(groceries(page)).toContainText("Sold out");
    await expect(groceries(page)).not.toContainText("left");
    await expect(groceries(page).getByRole("button", { name: /^Add .*Peanuts/ })).toHaveCount(0);
  } finally {
    await sql(`update public.inventory_levels set on_hand = $1 ${level}`, [before[0].on_hand]);
  }
});
