import { expect, test, type Page } from "@playwright/test";
import { sql } from "./auth-helpers";
import { FIXED_TIME, IS_LOCAL, origin } from "./env";
import { expectInCart, expectListFollows, expectMapWindow, expectUnderCart } from "./cart-helpers";

/**
 * The Store's customer site (ADR-101, amending ADR-084): the marketplace's own header and
 * footer (ADR-104), a home
 * of shelves, category pages with sort and filters, search results, and a page for each
 * product. Cards add in one press and become a − n + stepper.
 */

const store = origin("store");
const nav = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });
const market = `${origin(null)}/`;
const products = (page: Page) => page.getByRole("list", { name: "Products" });
const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });
/** The header's cart is read in the browser, so its name says the page listens to presses. */
const cartButton = (page: Page) => page.getByRole("banner").getByTestId("cart-button");
/** The shelf's sort and filters listen: the header's cart can be ready before them. */
const shelfLive = (page: Page) =>
  page.waitForFunction(() => {
    const sort = document.querySelector("main select");
    return !!sort && Object.keys(sort).some((key) => key.startsWith("__reactProps"));
  });
const live = (page: Page) => expect(cartButton(page)).toHaveAccessibleName(/\d items?$/);
/** A Store add opens the cart (owner, 2026-12-24); Continue shopping closes it again. */
async function continueShopping(page: Page) {
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await cart.getByRole("button", { name: "Continue shopping" }).click({ timeout: 15_000 });
  await expect(cart).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
});

test("Groceries opens the whole shop: every grocery, with the categories at the side", async ({ page }) => {
  await page.goto(market);
  await nav(page).getByRole("link", { name: "Groceries" }).click();
  await expect(page).toHaveURL(`${store}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All groceries");
  await expect(products(page)).toContainText("Peace Chin Chin");
  await expect(products(page)).toContainText("Bottled Water");
  await expect(page.getByRole("main")).not.toContainText("Jollof Rice");
  const aside = page.getByRole("complementary", { name: "Filters" });
  await expect(aside.getByRole("link", { name: /Snacks/ })).toHaveAttribute("href", "/category/snacks");

  // /shop is the same page, and the filters keep the main page's address.
  await shelfLive(page);
  await page.getByLabel("Sort by").selectOption("price-desc");
  await expect(page).toHaveURL(/^[^?]+\/\?sort=price-desc$/);
  await page.goto(`${store}/shop`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All groceries");

  // The landing page's Store tiles open the category's page.
  await page.goto(market);
  await page
    .locator("#categories")
    .getByRole("link", { name: /Snacks/ })
    .click();
  await expect(page).toHaveURL(`${store}/category/snacks`);
});

test("the filters stay just under the header at every height it has, to the very end", async ({ page }) => {
  await page.goto(`${store}/`);
  await live(page);
  await expectListFollows(page, page.getByRole("complementary", { name: "Filters" }));
});

test("a category's shelf sorts and filters, and the address keeps them", async ({ page }) => {
  await page.goto(`${store}/category/pantry`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("African pantry");
  await expect(page.getByRole("status").filter({ hasText: "products" })).toHaveText("2 products");
  const aside = page.getByRole("complementary", { name: "Filters" });
  await expect(aside.getByRole("link", { name: /African pantry/ })).toHaveAttribute("aria-current", "page");

  await shelfLive(page);
  await page.getByLabel("Sort by").selectOption("price-desc");
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText([
    "Evasda Tom Brown",
    "African Blends Roasted Peanuts",
  ]);
  await aside.getByLabel("Under $5").check();
  await expect(page).toHaveURL(`${store}/category/pantry?sort=price-desc&price=0-5`);
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText(["African Blends Roasted Peanuts"]);

  await page.reload();
  await expect(aside.getByLabel("Under $5")).toBeChecked();
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText(["African Blends Roasted Peanuts"]);
  // At the page's end the footer lies over the filters; reached by keyboard, one comes back into sight.
  await shelfLive(page);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await aside.getByLabel("On offer").focus();
  await expect(async () => {
    const box = (await aside.getByLabel("On offer").boundingBox())!;
    const footer = (await page.getByRole("contentinfo").boundingBox())!;
    expect(box.y + box.height).toBeLessThan(footer.y);
  }).toPass({ timeout: 5_000 });
  await page.keyboard.press("Space");
  await expect(page.getByText("Nothing matches these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "products" })).toHaveText("2 products");
  await expect(page).toHaveURL(`${store}/category/pantry?sort=price-desc`);

  expect((await page.goto(`${store}/category/no-such-aisle`))?.status()).toBe(404);
});

test("brands filter a shelf once products have them", async ({ page }) => {
  test.skip(!IS_LOCAL, "sets brands in the local database");
  const slugs = ["chin-chin", "sweet-plantain-strips"];
  const before = (await sql(`select slug, brand from public.products where slug = any($1)`, [slugs])).rows;
  try {
    await sql(
      `update public.products set brand = case slug when 'chin-chin' then 'Peace' else 'Goya' end
               where slug = any($1)`,
      [slugs],
    );
    await page.goto(`${store}/category/snacks`);
    await expect(card(page, "Peace Chin Chin")).toContainText("Peace");
    // As a customer does it: a little way down the page, and a click where the brand shows.
    await shelfLive(page);
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 180);
    const goya = page.getByRole("complementary", { name: "Filters" }).getByLabel("Goya");
    // On a 720px window the sidebar scrolls on its own, and Brand is near its end.
    await goya.scrollIntoViewIfNeeded();
    await expect(goya).toBeInViewport();
    await page.waitForTimeout(500);
    const box = (await goya.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(goya).toBeChecked();
    await expect(products(page).getByRole("heading", { level: 3 })).toHaveText(["Goya Sweet Plantain Strips"]);
    await expect(page).toHaveURL(`${store}/category/snacks?brand=Goya`);
  } finally {
    for (const row of before) await sql(`update public.products set brand = $1 where slug = $2`, [row.brand, row.slug]);
  }
});

test("the header's search finds groceries, and the results page lists every match", async ({ page }) => {
  await page.goto(`${store}/category/snacks`);
  const search = page.getByRole("banner").getByRole("searchbox", { name: "Search products" });
  await search.fill("chin chin");
  await expect(
    page.getByRole("list", { name: "Search results" }).getByRole("link", { name: /Peace Chin Chin/ }),
  ).toHaveAttribute("href", `${store}/products/chin-chin`);

  await page.goto(`${store}/search?q=water`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Results for “water”");
  await expect(products(page)).toContainText("Bottled Water");
  await expect(products(page)).not.toContainText("Peace Chin Chin");

  await page.goto(`${store}/search?q=zzzz`);
  await expect(page.getByText("Nothing found. Try another word, or browse the categories.")).toBeVisible();
  await page.goto(`${store}/search`);
  await expect(page).toHaveURL(`${store}/shop`);
});

test("Add turns into a stepper; the shared cart and the landing page agree", async ({ page }) => {
  await page.goto(`${store}/category/snacks`);
  await live(page);
  const size = async () => {
    const box = (await card(page, "Peace Chin Chin").boundingBox())!;
    return [box.width, box.height];
  };
  const before = await size();
  await card(page, "Peace Chin Chin").getByRole("button", { name: "Add to cart, Peace Chin Chin" }).click();
  await continueShopping(page);
  const stepper = page.getByRole("group", { name: "Peace Chin Chin in cart" });
  await expect(stepper).toContainText("1 in cart", { timeout: 15_000 });
  // The stepper takes the round +'s place beside the price: the card stays as it was.
  expect(await size()).toEqual(before);
  await stepper.getByRole("button", { name: "Add one Peace Chin Chin" }).click();
  await expect(stepper).toContainText("2 in cart", { timeout: 15_000 });
  await expect(cartButton(page)).toHaveAccessibleName("Cart $7.98, 2 items");

  await page.goto(`${origin(null)}/`);
  await expect(cartButton(page)).toHaveAccessibleName("Cart $7.98, 2 items");

  await page.goto(`${store}/category/snacks`);
  await live(page);
  await page.getByRole("button", { name: "Remove one Peace Chin Chin" }).click();
  await expect(stepper).toContainText("1 in cart", { timeout: 15_000 });
  await page.getByRole("button", { name: "Remove Peace Chin Chin from cart" }).click();
  await expect(page.getByRole("button", { name: "Add to cart, Peace Chin Chin" })).toBeVisible({ timeout: 15_000 });
  await expect(cartButton(page)).toHaveAccessibleName("Cart $0.00, 0 items");
});

test("the number between − and + can be typed in, on the card and in the cart", async ({ page }) => {
  // UI_UX §3.6 (owner request 2026-12-24).
  await page.goto(`${store}/category/snacks`);
  await live(page);
  await card(page, "Peace Chin Chin").getByRole("button", { name: "Add to cart, Peace Chin Chin" }).click();
  await continueShopping(page);
  const box = page.getByRole("textbox", { name: "Quantity of Peace Chin Chin in cart" });
  await expect(box).toHaveValue("1", { timeout: 15_000 });
  await box.fill("6");
  await box.press("Enter");
  await expect(cartButton(page)).toHaveAccessibleName("Cart $23.94, 6 items", { timeout: 15_000 });
  // More than the cart holds becomes the most, and says why.
  await box.fill("250");
  await box.press("Enter");
  await expect(box).toHaveValue("99", { timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: "You can have up to 99 of one item." })).toBeVisible();

  // In the cart: Escape puts the number back without closing it; 0 takes the line out.
  await cartButton(page).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  const line = cart.getByRole("textbox", { name: "Quantity of Peace Chin Chin" });
  await line.fill("3");
  await line.press("Escape");
  await expect(line).toHaveValue("99");
  await expect(cart).toBeVisible();
  await line.fill("0");
  await line.press("Enter");
  await expect(cartButton(page)).toHaveAccessibleName("Cart $0.00, 0 items", { timeout: 15_000 });
});

test("Add opens the cart (no small card), half the window tall, with Continue shopping beside Checkout", async ({
  page,
}) => {
  // UI_UX §2.8 and §5.10 (owner, 2026-12-24).
  await page.goto(`${store}/category/snacks`);
  await live(page);
  await page.getByRole("button", { name: "Add to cart, Peace Chin Chin" }).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toContainText("Peace Chin Chin", { timeout: 15_000 });
  await expect(page.getByRole("status").filter({ hasText: "Added to your cart" })).toHaveCount(0);
  const size = page.viewportSize()!;
  const box = (await cart.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(Math.max(440, size.height / 2 - 24) + 1);
  const keep = cart.getByRole("button", { name: "Continue shopping" });
  // The amount is on the button; there is no row of its own for it.
  const amount = (await cartButton(page).getAttribute("aria-label"))!.match(/\$[\d,]+\.\d\d/)![0];
  const checkout = cart.getByRole("link", { name: `Checkout ${amount}`, exact: true });
  await expect(cart.getByText("Subtotal")).toHaveCount(0);
  // Level with each other, read in one go: the row is still unfolding when the cart opens.
  await expect(checkout).toBeVisible();
  const tops = await cart.evaluate((el) =>
    [...el.querySelectorAll("button, a")]
      .filter((b) => /^(Continue shopping|Checkout)/.test(b.textContent!.trim()))
      .map((b) => b.getBoundingClientRect().top),
  );
  expect(tops).toHaveLength(2);
  expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThan(2);
  // Continue shopping closes it and leaves the customer where they were.
  const url = page.url();
  await keep.click();
  await expect(cart).toBeHidden();
  expect(page.url()).toBe(url);
  await page.getByRole("button", { name: "Remove Peace Chin Chin from cart" }).click();
  await expect(cartButton(page)).toHaveAccessibleName("Cart $0.00, 0 items", { timeout: 15_000 });
});

test("a refusal shows its card under the header's cart, on a phone too", async ({ page }) => {
  await page.goto(`${store}/category/snacks`);
  await live(page);
  await page.getByRole("button", { name: "Add to cart, Peace Chin Chin" }).click();
  await continueShopping(page);
  await page.route("**/api/cart", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, json: { message: "Only 3 left." } })
      : route.fallback(),
  );
  await page.getByRole("button", { name: "Add one Peace Chin Chin" }).click();
  const refused = page.getByRole("status").filter({ hasText: "Only 3 left." });
  await expect(refused).toBeVisible();
  await expectUnderCart(page, refused);
  await page.setViewportSize({ width: 390, height: 700 });
  await expectUnderCart(page, refused);
  // The header narrows as the page scrolls.
  await page.evaluate(() => window.scrollTo(0, 400));
  await expectUnderCart(page, refused);
});

test("the address opens the map over the Store's page", async ({ page }) => {
  await page.goto(`${store}/`);
  await live(page);
  await expectMapWindow(page);
});

test("dishes and groceries go to the one checkout from the Store", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#drinks`);
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);

  await page.goto(`${store}/category/drinks`);
  await live(page);
  await page.getByRole("button", { name: "Add to cart, Bottled Water" }).click();
  await expect(cartButton(page)).toHaveAccessibleName(/, 2 items$/, { timeout: 15_000 });
  // The add opened the cart.
  await page.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
});

test("an item sold by weight is shown for the store only and cannot be added", async ({ page }) => {
  await page.goto(`${store}/category/meat-fish`);
  await expect(card(page, "Goat Meat")).toContainText("In store only");
  await expect(card(page, "Goat Meat")).toContainText("/ lb");
  await expect(card(page, "Goat Meat").getByRole("button")).toHaveCount(0);
  await card(page, "Goat Meat").getByRole("link", { name: "Goat Meat" }).click();
  await expect(page).toHaveURL(`${store}/products/goat-meat`);
  await expect(page.getByText("Sold by weight at the counter. Visit the store to buy it.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add to cart/ })).toHaveCount(0);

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

test("a product has its own page; an unknown one is not found", async ({ page }) => {
  await page.goto(`${store}/products/chin-chin`);
  await expect(page).toHaveTitle(/^Peace Chin Chin/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Peace Chin Chin");
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link", { name: "Snacks" })).toHaveAttribute("href", "/category/snacks");
  await expect(page.getByRole("region", { name: "More from Snacks" })).toContainText("Goya Sweet Plantain Strips");

  await live(page);
  await page.getByRole("button", { name: "One more" }).click();
  // The buy card's last segment: the total, then Add to cart (UI_UX §5.10).
  await expect(page.getByText("Total $7.98")).toBeVisible();
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByText("2 in your cart")).toBeVisible({ timeout: 15_000 });
  // The cart itself opens to confirm it, as from the shop's cards.
  await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Peace Chin Chin");
  await continueShopping(page);
  await expect(cartButton(page)).toHaveAccessibleName("Cart $7.98, 2 items");

  expect((await page.goto(`${store}/products/no-such-thing`))?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("That's not on our shelves.");
});

test("extra photos show on the product's page", async ({ page }) => {
  test.skip(!IS_LOCAL, "adds photo rows in the local database");
  const { rows } = await sql(`select id as product from public.products where slug = 'chin-chin'`);
  const { product } = rows[0];
  const extra = `products/${product}/00000000-0000-4000-8000-00000000e2e1.webp`;
  try {
    await sql(
      `insert into public.product_images (product_id, storage_path, width, height, in_gallery, sort_order)
       values ($1, $2, 900, 900, true, 99)`,
      [product, extra],
    );
    await page.goto(`${store}/products/chin-chin`);
    const thumbs = page.getByRole("list", { name: "Photos" });
    await expect(thumbs.getByRole("button")).toHaveCount(2);
    await thumbs.getByRole("button", { name: "Photo 2 of 2" }).click();
    await expect(thumbs.getByRole("button", { name: "Photo 2 of 2" })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await sql(`delete from public.product_images where storage_path = $1`, [extra]);
  }
});

test("the landing page's search finds groceries", async ({ page }) => {
  const { items } = (await (await page.request.get(`${origin(null)}/api/search`)).json()) as {
    items: { name: string; href: string; price: string }[];
  };
  expect(items.find((i) => i.name === "Peace Chin Chin")?.href).toBe(`${store}/products/chin-chin`);
  expect(items.find((i) => i.name === "Goat Meat")?.price).toMatch(/\/ lb$/);
});

test("every Store page keeps the marketplace's header, and its logo leads back to the marketplace", async ({
  page,
}) => {
  for (const path of ["/", "/shop", "/category/snacks", "/products/chin-chin", "/sign-in"]) {
    await page.goto(`${store}${path}`);
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("link", { name: /^Makola Marketplace/ })).toHaveAttribute("href", market);
    await expect(nav(page).getByRole("link", { name: "Groceries" })).toHaveAttribute("href", `${store}/`);
    await expect(nav(page).getByRole("link", { name: "Market favorites" })).toHaveAttribute(
      "href",
      `${market}#products`,
    );
    await expect(banner).not.toContainText("Makola Store");
  }
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByRole("main")).toHaveCount(1);

  await page
    .getByRole("banner")
    .getByRole("link", { name: /^Makola Marketplace/ })
    .click();
  await expect(page).toHaveURL(market);
});

test("low stock shows how many are left and the stepper stops there; none left is sold out", async ({ page }) => {
  test.skip(!IS_LOCAL, "sets stock in the local database");
  // This spec's own product: no other spec counts it.
  const level = `where variant_id = (select v.id from public.product_variants v
    join public.products p on p.id = v.product_id and p.slug = 'roasted-peanuts')`;
  const before = (await sql(`select inventory_location_id, on_hand from public.inventory_levels ${level}`)).rows;
  expect(before).toHaveLength(1);
  const peanuts = (p: Page) => card(p, "Roasted Peanuts");
  try {
    await sql(`update public.inventory_levels set on_hand = 2 ${level}`);
    await page.goto(`${store}/category/pantry`);
    await live(page);
    await expect(peanuts(page)).toContainText("Only 2 left");
    await peanuts(page)
      .getByRole("button", { name: /^Add to cart, .*Peanuts/ })
      .click();
    await continueShopping(page);
    const more = peanuts(page).getByRole("button", { name: /^Add one .*Peanuts/ });
    await expect(more).toBeEnabled({ timeout: 15_000 });
    await more.click();
    await expect(peanuts(page)).toContainText("2 in cart", { timeout: 15_000 });
    await expect(more).toBeDisabled();

    await sql(`update public.inventory_levels set on_hand = 0 ${level}`);
    await page.reload();
    await expect(peanuts(page)).toContainText("Sold out");
    await expect(peanuts(page)).not.toContainText("left");
    await expect(peanuts(page).getByRole("button")).toHaveCount(0);
  } finally {
    await sql(`update public.inventory_levels set on_hand = $1 ${level}`, [before[0].on_hand]);
  }
});
