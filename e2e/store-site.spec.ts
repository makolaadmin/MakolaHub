import { randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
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

/**
 * `shelf`: a category of the test's own with two products, Evasda Tom Brown ($6.49) and African
 * Blends Roasted Peanuts ($4.49), so a count or an order never depends on what else is for sale.
 */
const SHELF = "E2E shelf";
const test = base.extend<{ shelf: string }>({
  shelf: async ({}, run, testInfo) => {
    testInfo.skip(!IS_LOCAL, "adds a category to the local database");
    const slug = `e2e-shelf-${randomUUID().slice(0, 8)}`;
    try {
      await sql(
        `with shelf as (
           insert into public.categories (division_id, slug, name, sort_order)
           select id, $1, $2, 999 from public.divisions where code = 'store' returning id, division_id)
         insert into public.category_assignments (category_id, offering_id)
         select shelf.id, o.id from shelf
         join public.division_offerings o on o.division_id = shelf.division_id
         join public.products p on p.id = o.product_id and p.slug in ('tom-brown', 'roasted-peanuts')`,
        [slug, SHELF],
      );
      await run(`${store}/category/${slug}`);
    } finally {
      await sql("delete from public.categories where slug = $1", [slug]);
    }
  },
});

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
});

test("Groceries opens the whole shop: every grocery, with the categories at the side", async ({ page }) => {
  await page.goto(market);
  await nav(page).getByRole("link", { name: "Groceries" }).click();
  await expect(page).toHaveURL(`${store}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All groceries");
  await expect(products(page)).toContainText("Peace Chin Chin");
  await expect(products(page)).toContainText("Evasda Tom Brown");
  await expect(page.getByRole("main")).not.toContainText("Jollof Rice");
  const aside = page.getByRole("complementary", { name: "Filters" });
  // The home is all the products: no trail, and no option says so (owner request, 2026-12-27).
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs).toHaveCount(0);
  await expect(aside.getByLabel("All groceries")).toHaveCount(0);
  await expect(aside.getByLabel("Snacks")).not.toBeChecked();

  // A category ticked here moves nothing: no trail comes in above the list.
  await shelfLive(page);
  const snacks = aside.getByLabel("Snacks");
  const place = (await snacks.boundingBox())!.y;
  await snacks.check();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Snacks");
  await expect(crumbs).toHaveCount(0);
  expect((await snacks.boundingBox())!.y).toBeCloseTo(place, 0);
  await snacks.uncheck();

  // /shop is the same page, and the filters keep the main page's address.
  await shelfLive(page);
  await page.getByLabel("Sort by").selectOption("price-desc");
  await expect(page).toHaveURL(/^[^?]+\/\?sort=price-desc$/);
  await page.goto(`${store}/shop`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All groceries");

  // The landing page's Store tiles open the category's page.
  await page.goto(market);
  await page.locator("#categories").getByRole("link", { name: "Snacks", exact: true }).click();
  await expect(page).toHaveURL(`${store}/category/snacks`);
});

test("the filters stay just under the header at every height it has, to the very end", async ({ page }) => {
  await page.goto(`${store}/`);
  await live(page);
  await expectListFollows(page, page.getByRole("complementary", { name: "Filters" }));
});

test("a category's shelf sorts and filters, and the address keeps them", async ({ page, shelf }) => {
  await page.goto(shelf);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(SHELF);
  await expect(page.getByRole("status").filter({ hasText: "products" })).toHaveText("2 products");
  const aside = page.getByRole("complementary", { name: "Filters" });
  await expect(aside.getByLabel(SHELF)).toBeChecked();

  await shelfLive(page);
  await page.getByLabel("Sort by").selectOption("price-desc");
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText([
    "Evasda Tom Brown",
    "African Blends Roasted Peanuts",
  ]);
  await aside.getByLabel("Highest price").fill("5");
  await expect(page).toHaveURL(`${shelf}?sort=price-desc&price=0-5`);
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText(["African Blends Roasted Peanuts"]);

  await page.reload();
  await expect(aside.getByLabel("Highest price")).toHaveValue("5");
  await expect(products(page).getByRole("heading", { level: 3 })).toHaveText(["African Blends Roasted Peanuts"]);
  // At the page's end the filters have gone up under the header; reached by keyboard, one comes back into sight.
  await shelfLive(page);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  const top = aside.getByRole("checkbox").first();
  await top.focus();
  await expect(async () => {
    const box = (await top.boundingBox())!;
    const header = await page.evaluate(
      () => document.querySelector("[class*=siteHeader]")!.getBoundingClientRect().bottom,
    );
    expect(box.y).toBeGreaterThan(header);
  }).toPass({ timeout: 5_000 });
  await aside.getByLabel("On offer").focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Nothing matches these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "products" })).toHaveText("2 products");
  await expect(page).toHaveURL(`${shelf}?sort=price-desc`);

  expect((await page.goto(`${store}/category/no-such-aisle`))?.status()).toBe(404);
  // One with nothing for sale keeps its page: the main page may link to it.
  const { rows } = await sql(
    `select c.slug, c.name from public.categories c join public.divisions d on d.id = c.division_id
     where d.code = 'store' and c.slug = 'fresh-produce' and c.is_visible and c.archived_at is null`,
  );
  if (rows[0]) {
    expect((await page.goto(`${store}/category/${rows[0].slug}`))?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(rows[0].name);
    await expect(page.getByText("Nothing here right now.")).toBeVisible();
    await expect(page.getByRole("link", { name: "See all products" })).toHaveAttribute("href", "/");
  }
});

test("the side lists four categories and fits the window; More categories opens them all", async ({ page }) => {
  await page.goto(`${store}/`);
  await shelfLive(page);
  const aside = page.getByRole("complementary", { name: "Filters" });
  // Those with the most products.
  const listed = aside.getByRole("group", { name: "Categories" }).getByRole("checkbox");
  expect(await listed.count()).toBeLessThanOrEqual(4);
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 400);
  await expect(aside.getByLabel("In stock")).toBeInViewport({ ratio: 1 });
  expect(await aside.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(false);

  await aside.getByRole("link", { name: "More categories" }).click();
  await expect(page).toHaveURL(`${store}/categories`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Categories");
  await page
    .getByRole("list", { name: "Categories" })
    .getByRole("link", { name: /^Snacks/ })
    .click();
  await expect(page).toHaveURL(`${store}/category/snacks`);
});

test("categories are ticked one at a time, and the address keeps the choice", async ({ page }) => {
  await page.goto(`${store}/category/pantry`);
  await shelfLive(page);
  const aside = page.getByRole("complementary", { name: "Filters" });
  const title = page.getByRole("heading", { level: 1 });
  const first = products(page).getByRole("listitem").first();
  const top = (await first.boundingBox())!.y;

  await aside.getByLabel("Snacks").check();
  // The pantry's own tick went: one at a time.
  await expect(aside.getByRole("group", { name: "Categories" }).getByRole("checkbox", { checked: true })).toHaveCount(
    1,
  );
  await expect(title).toHaveText("Snacks");
  await expect(page).toHaveTitle("Snacks | Makola Store");
  await expect(page).toHaveURL(`${store}/category/snacks`);
  await expect(products(page)).toContainText("Peace Chin Chin");
  await expect(products(page)).not.toContainText("Evasda Tom Brown");

  await page.reload();
  await shelfLive(page);
  await expect(aside.getByLabel("Snacks")).toBeChecked();
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("listitem")).toHaveText(["Home", "Snacks"]);

  // Tapped again, it goes, and the whole shop is back.
  await aside.getByLabel("Snacks").uncheck();
  await expect(page).toHaveURL(`${store}/`);
  await expect(products(page)).toContainText("Evasda Tom Brown");
  await expect(crumbs).toHaveCount(0);
  // The title and the trail went, and the products stayed where they were.
  expect((await first.boundingBox())!.y).toBeCloseTo(top, 0);
});

test("the price range is dragged by its handles or worked by keyboard, and all of it means any price", async ({
  page,
  shelf,
}) => {
  await page.goto(shelf);
  await shelfLive(page);
  const aside = page.getByRole("complementary", { name: "Filters" });
  const lowest = aside.getByLabel("Lowest price");
  const highest = aside.getByLabel("Highest price");
  const top = Number(await highest.inputValue());
  const names = products(page).getByRole("heading", { level: 3 });
  await expect(names).toHaveCount(2);

  await highest.scrollIntoViewIfNeeded();
  const line = (await highest.boundingBox())!;
  const at = (dollars: number) => [line.x + (line.width * dollars) / top, line.y + line.height / 2] as const;
  await page.mouse.move(...at(top));
  await page.mouse.down();
  // Between two prices the handle is still right under the pointer, not on the nearest step.
  const handle = aside.locator('[data-end="hi"]');
  for (const dollars of [6.1, 5.63, 5.38, 5.04]) {
    await page.mouse.move(...at(dollars));
    await expect
      .poll(async () => {
        const box = (await handle.boundingBox())!;
        return Math.abs(box.x + box.width / 2 - at(dollars)[0]);
      })
      .toBeLessThan(1);
  }
  // The shelf waits until the handle is let go.
  await expect(highest).toHaveValue("5");
  await expect(names).toHaveCount(2);
  await page.mouse.up();
  await expect(names).toHaveText(["African Blends Roasted Peanuts"]);
  await expect(page).toHaveURL(`${shelf}?price=0-5`);

  await highest.focus();
  await page.keyboard.press("End");
  await expect(names).toHaveCount(2);
  await expect(page).toHaveURL(shelf);
  await lowest.focus();
  await page.keyboard.press("ArrowRight");
  await expect(lowest).toHaveValue("0.25");
  await expect(page).toHaveURL(`${shelf}?price=0.25-`);
});

test("a handle taken before the page is ready follows as soon as it is", async ({ page, shelf }) => {
  // The page is drawn, but its scripts are held back.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\/_next\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(shelf, { waitUntil: "commit" });
  const aside = page.getByRole("complementary", { name: "Filters" });
  const highest = aside.getByLabel("Highest price");
  // In sight only once the styles are in: before that the page is one long list.
  await expect(highest).toBeInViewport();
  const top = Number(await highest.inputValue());
  const line = (await highest.boundingBox())!;
  const at = (dollars: number) => [line.x + (line.width * dollars) / top, line.y + line.height / 2] as const;
  await page.mouse.move(...at(top));
  await page.mouse.down();
  await page.mouse.move(...at(6), { steps: 3 });
  await expect(highest).toHaveValue(String(top));

  release();
  await shelfLive(page);
  // Still held down, never pressed again; well past the middle, it is still the right-hand handle.
  await page.mouse.move(...at(2.6));
  await page.mouse.move(...at(2.5));
  await expect(highest).toHaveValue("2.5");
  await expect(aside.getByLabel("Lowest price")).toHaveValue("0");
  await page.mouse.up();
  await expect(page).toHaveURL(`${shelf}?price=0-2.5`);
});

test("on a phone the title leads, and Filters and Sort by share the line under it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${store}/category/pantry`);
  const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const filters = (await page.getByRole("button", { name: "Filters" }).boundingBox())!;
  const sort = (await page.getByLabel("Sort by").boundingBox())!;
  expect(filters.y).toBeGreaterThan(title.y + title.height);
  expect(sort.y).toBeCloseTo(filters.y, 0);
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
    // The filters fit a 720px window: nothing scrolls inside them.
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

test("a brand has its own page, found from its product and from Brands (ADR-150)", async ({ page }) => {
  test.skip(!IS_LOCAL, "sets brands in the local database");
  // Any three on sale, but not the products of the test above: the two may run side by side.
  const before = (
    await sql(
      `select distinct p.slug, p.brand from public.products p join public.division_offerings o on o.product_id = p.id
       join public.divisions d on d.id = o.division_id
       where d.code = 'store' and o.status = 'active' and p.slug not in ('chin-chin', 'sweet-plantain-strips')
       order by p.slug limit 3`,
    )
  ).rows;
  const slugs = before.map((r) => r.slug);
  const names = (await sql(`select name from public.brands`)).rows.map((r) => r.name);
  const peace = `${store}/brand/e2e-peace`;
  const title = page.getByRole("heading", { level: 1 });
  try {
    await sql(
      `update public.products set brand = case slug when $2 then 'E2E Other' else 'E2E Peace' end
               where slug = any($1)`,
      [slugs, slugs[2]],
    );
    await page.goto(`${store}/products/${slugs[0]}`);
    await page.getByRole("main").getByRole("link", { name: "E2E Peace" }).click();
    await expect(page).toHaveURL(peace);
    await expect(title).toHaveText("E2E Peace");
    await expect(products(page).getByRole("article")).toHaveCount(2);

    // The page's own brand is not a filter: Clear keeps it.
    await shelfLive(page);
    const filters = page.getByRole("complementary", { name: "Filters" });
    const clear = page.getByRole("button", { name: "Clear filters" });
    await expect(clear).toHaveCount(0);
    await filters.getByLabel("In stock").check();
    await expect(page).toHaveURL(`${peace}?stock=1`);
    await clear.click();
    await expect(page).toHaveURL(peace);
    await expect(title).toHaveText("E2E Peace");

    // Another brand beside it makes it a filter of the whole shop.
    // Whichever the side lists, as it lists only those with the most products.
    const other = filters
      .getByRole("group", { name: "Brand" })
      .locator("label")
      .filter({ has: page.getByRole("checkbox", { checked: false }) })
      .first();
    const name = (await other.locator("span").textContent())!;
    const count = Number(await other.locator("small").textContent());
    await other.click();
    await expect.poll(() => new URL(page.url()).searchParams.getAll("brand")).toEqual(["E2E Peace", name]);
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(products(page).getByRole("article")).toHaveCount(2 + count);

    await filters.getByRole("link", { name: "More brands" }).click();
    await expect(page).toHaveURL(`${store}/brands`);
    await expect(title).toHaveText("Brands");
    const tile = page.getByRole("list", { name: "Brands" }).getByRole("link", { name: /^E2E Peace/ });
    await expect(tile).toContainText("2 products");
    await tile.click();
    await expect(page).toHaveURL(peace);
    expect((await page.goto(`${store}/brand/no-such-brand`))!.status()).toBe(404);
  } finally {
    for (const row of before) await sql(`update public.products set brand = $1 where slug = $2`, [row.brand, row.slug]);
    await sql(`delete from public.brands where name like 'E2E %' and name <> all($1)`, [names]);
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
  // Its own button; Goes well with has one for each of its products ("Add to cart, …").
  await expect(page.getByRole("button", { name: "Add to cart", exact: true })).toHaveCount(0);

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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing in here");
});

test("Goes well with offers other categories' products and adds one in a tap", async ({ page }) => {
  await page.goto(`${store}/products/chin-chin`);
  const pairs = page.getByRole("region", { name: "Goes well with" });
  const names = await pairs.getByRole("link").allTextContents();
  expect(names.length).toBeGreaterThan(0);
  expect(names.length).toBeLessThanOrEqual(3);
  // Never the product itself, nor what More from already shows.
  const more = await page.getByRole("region", { name: "More from Snacks" }).getByRole("link").allTextContents();
  for (const name of names) expect(["Peace Chin Chin", ...more]).not.toContain(name);

  await live(page);
  const add = pairs.getByRole("button", { name: /^Add to cart, / }).first();
  const name = (await add.getAttribute("aria-label"))!.replace("Add to cart, ", "");
  const before = (await pairs.boundingBox())!;
  await add.click();
  await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText(name);
  await continueShopping(page);
  await expect(pairs.getByRole("group", { name: `${name} in cart` })).toBeVisible();
  // The + became − n + in its place: the list keeps its size.
  expect((await pairs.boundingBox())!.height).toBe(before.height);
});

test("a product with several packs has no Goes well with", async ({ page }) => {
  test.skip(!IS_LOCAL, "finds one in the local database");
  const { rows } = await sql(
    `select p.slug from public.products p
     join public.division_offerings o on o.product_id = p.id and o.status = 'active'
     join public.divisions d on d.id = o.division_id and d.code = 'store'
     join public.product_variants v on v.product_id = p.id and v.archived_at is null
     group by p.slug having count(*) > 1 order by p.slug limit 1`,
  );
  await page.goto(`${store}/products/${rows[0].slug}`);
  await expect(page.getByRole("group", { name: "Pack" }).getByRole("radio").nth(1)).toBeVisible();
  await expect(page.getByRole("region", { name: "Goes well with" })).toHaveCount(0);
});

test("the groceries under a product are one line that never scrolls sideways, at any width", async ({ page }) => {
  await page.goto(`${store}/products/chin-chin`);
  const slugs = await page.evaluate(async () => {
    const html = await (await fetch("/")).text();
    return [...new Set([...html.matchAll(/href="\/products\/([a-z0-9-]+)"/g)].map((m) => m[1]!))];
  });
  // One line of five or three; on phones two lines of two.
  const most: Record<number, number> = { 1366: 5, 1100: 5, 900: 3, 390: 4, 320: 4 };
  let rows = 0;
  for (const slug of ["chin-chin", ...slugs.filter((s) => s !== "chin-chin").slice(0, 5)]) {
    await page.goto(`${store}/products/${slug}`);
    const row = page.getByRole("region", { name: /^More / }).getByRole("list");
    if ((await row.count()) === 0) continue;
    rows++;
    for (const width of [1366, 1100, 900, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await row.evaluate((list) => {
        const box = list.getBoundingClientRect();
        const cards = [...list.children].map((c) => c.getBoundingClientRect()).filter((c) => c.width > 0);
        return {
          cards: cards.length,
          of: list.children.length,
          scrolls: list.scrollWidth > list.clientWidth || /auto|scroll/.test(getComputedStyle(list).overflowX),
          outside: cards.filter((c) => c.right > box.right + 1 || c.left < box.left - 1).length,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(seen, `${slug} at ${width}`).toMatchObject({ scrolls: false, outside: 0, page: 0 });
      // All that fit: fewer only when its category has fewer.
      expect(seen.cards, `${slug} at ${width}`).toBe(Math.min(most[width]!, seen.of));
    }
  }
  expect(rows).toBeGreaterThan(0);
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

test("low stock shows how many are left and the stepper stops there; none left is sold out", async ({
  page,
  shelf,
}) => {
  test.skip(!IS_LOCAL, "sets stock in the local database");
  // This spec's own product: no other spec counts it.
  const level = `where variant_id = (select v.id from public.product_variants v
    join public.products p on p.id = v.product_id and p.slug = 'roasted-peanuts')`;
  const before = (await sql(`select inventory_location_id, on_hand from public.inventory_levels ${level}`)).rows;
  expect(before).toHaveLength(1);
  const peanuts = (p: Page) => card(p, "Roasted Peanuts");
  try {
    await sql(`update public.inventory_levels set on_hand = 2 ${level}`);
    await page.goto(shelf);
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
