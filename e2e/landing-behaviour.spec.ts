import { expect, test, type Page } from "@playwright/test";
import { FIXED_TIME, origin } from "./env";
import { expectInCart } from "./cart-helpers";

/** Landing page behaviour checklist (UI_UX §2.3, FR-L-*, ADR-049). */

/** Product cards: links to product pages, from the demo catalogue (seed/02_catalogue.sql). */
const cards = (page: Page) => page.locator("#products a[data-division]:visible");
// The cards are whatever is Featured, which staff change: tests pick by division, not by dish.
const kitchenCard = (page: Page) => cards(page).and(page.locator('[data-division="kitchen"]')).first();
const storeCard = (page: Page) => cards(page).and(page.locator('[data-division="store"]')).first();
const pill = (page: Page, label: string) =>
  page.getByRole("group", { name: "Filter products" }).getByRole("button", { name: label, exact: true });
const navRow = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });
const siteHeader = (page: Page) => page.locator("header").locator("..");

const scrollTo = async (page: Page, top: number) => {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
};

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
  await page.goto(`${origin(null)}/`);
});

test("shows four favorites from each division with the All filter by default", async ({ page }) => {
  await expect(pill(page, "All products")).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(8);
  await expect(cards(page).filter({ hasText: "Kitchen" }).first()).toBeVisible();
  await expect(cards(page).filter({ hasText: "Store" }).first()).toBeVisible();
});

test("pills filter by division", async ({ page }) => {
  await pill(page, "Restaurant").click();
  await expect(cards(page)).toHaveCount(4);
  for (const card of await cards(page).all()) await expect(card).toHaveAttribute("data-division", "kitchen");
  await expect(page.locator("#products h2")).toBeInViewport();

  await pill(page, "Groceries").click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).first()).toHaveAttribute("data-division", "store");

  await pill(page, "All products").click();
  await expect(cards(page)).toHaveCount(8);
  await expect(pill(page, "All products")).toHaveAttribute("aria-pressed", "true");
});

test("search pops open matches from everything sold online, with Enter, arrows and Escape", async ({ page }) => {
  const { items } = (await (await page.request.get(`${origin(null)}/api/search`)).json()) as {
    items: { name: string; description: string | null; href: string; division: string }[];
  };
  expect(items.length).toBeGreaterThan(8);
  // An item that is not on the page: the search is not limited to the favorites.
  const shown = await cards(page).evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  const other = items.find((i) => i.division === "kitchen" && !shown.includes(i.href))!;

  const search = page.getByRole("searchbox", { name: "Search products" });
  const results = page.getByRole("list", { name: "Search results" });
  await expect(async () => {
    await search.fill("");
    await search.fill(other.name);
    await expect(results.getByRole("link").first()).toHaveAttribute("href", other.href, { timeout: 1_000 });
  }).toPass();
  await expect(results.getByRole("link").first()).toContainText(/\$\d/);
  await expect(results).toBeInViewport();
  await expect(cards(page)).toHaveCount(8);

  // Enter goes to the first match, Up goes back to the field, Escape closes.
  await search.press("Enter");
  await expect(results.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(results).toBeHidden();
  await expect(search).toHaveValue(other.name);

  await search.fill("zzzz");
  await expect(page.getByText("Nothing found.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See the full menu" })).toHaveAttribute("href", `${origin("kitchen")}/`);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(page.getByText("Nothing found.")).toBeHidden();

  await search.fill(other.name);
  await expect(results).toBeVisible();
  await page.locator("h1").click({ force: true, position: { x: 5, y: 5 } });
  await expect(results).toBeHidden();
  await search.fill(other.name);
  await results.getByRole("link").first().click();
  await expect(page).toHaveURL(other.href);
});

test("the search data is public only: staff hosts have none", async ({ page }) => {
  expect((await page.request.get(`${origin("admin")}/api/search`)).status()).toBe(404);
});

test("product cards and category tiles open the division's site; the landing page has no add-to-cart", async ({
  page,
}) => {
  const dish = (await kitchenCard(page).getAttribute("href"))!;
  expect(dish.startsWith(`${origin("kitchen")}/menu/`)).toBe(true);
  expect((await storeCard(page).getAttribute("href"))!.startsWith(`${origin("store")}/products/`)).toBe(true);
  await expect(page.locator("#categories").getByRole("link", { name: /Meat & fish/ })).toHaveAttribute(
    "href",
    `${origin("store")}/category/meat-fish`,
  );
  await expect(page.locator("#products").getByRole("button", { name: /add|basket/i })).toHaveCount(0);

  await kitchenCard(page).click();
  await expect(page).toHaveURL(dish);
  // The Kitchen opens on its menu with the dish's window open.
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("one cart across the sites: an item added on the Kitchen shows on the landing page", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/menu/jollof-rice`);
  await page
    .getByRole("dialog", { name: "Jollof Rice" })
    .getByRole("button", { name: /^Add to Order/ })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Added to your order" })).toContainText("Jollof Rice");
  await expectInCart(page, 1);

  await page.goto(`${origin(null)}/`);
  const cart = page.getByRole("banner").getByTestId("cart-button");
  await expect(cart).toHaveAccessibleName("Cart $12.99, 1 item");
  await cart.click();
  const panel = page.getByRole("dialog", { name: "Your cart" });
  await expect(panel.getByRole("region", { name: "Makola Kitchen" })).toContainText("Jollof Rice");
  await expect(panel).toContainText("$12.99");
  // The one checkout opens with the same cart.
  await panel.getByRole("link", { name: "Checkout", exact: true }).click();
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
  await expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Jollof Rice");

  await page.goto(`${origin(null)}/`);
  await cart.click();
  await panel.getByRole("button", { name: "Empty cart" }).click();
  await expect(panel).toContainText("Your cart is empty.");
});

test("two-row header: links open the division sites, and the header pins and condenses", async ({ page }) => {
  await expect(navRow(page).getByRole("link", { name: "Restaurant" })).toHaveAttribute("href", `${origin("kitchen")}/`);
  await expect(navRow(page).getByRole("link", { name: "Groceries" })).toHaveAttribute("href", `${origin("store")}/`);
  const bar = await siteHeader(page).boundingBox();
  expect(bar?.height ?? 0).toBeLessThan(150);

  await expect(siteHeader(page)).toHaveCSS("position", "relative");
  await scrollTo(page, 150);
  await expect(siteHeader(page)).toHaveCSS("position", "fixed");
  await scrollTo(page, 1400);
  // Scrolling down tucks the second row away; scrolling up brings it back.
  await expect(navRow(page)).toBeHidden();
  await scrollTo(page, 1200);
  await expect(navRow(page)).toBeVisible();
  await scrollTo(page, 0);
  await expect(siteHeader(page)).toHaveCSS("position", "relative");
});

test("on a phone the links and search tuck away on the way down and return on the way up", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(async () => {
    // Retried: a scroll made before the header has hydrated is not seen by it.
    await scrollTo(page, 150);
    await scrollTo(page, 1400);
    await expect(navRow(page)).toBeHidden({ timeout: 1_000 });
  }).toPass();
  // The browser's address bar hides, so the window grows: the header stays short and the page still.
  const room = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await room();
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(500);
  await expect(navRow(page)).toBeHidden();
  expect(await room()).toBe(before);
  await page.setViewportSize({ width: 390, height: 844 });
  await scrollTo(page, 1200);
  await expect(navRow(page)).toBeVisible();
});

test("Browse and Account open panels of links; Escape closes them", async ({ page }) => {
  const header = page.locator("header");
  const categories = header.getByRole("button", { name: "Browse" });
  const store = header.getByRole("link", { name: "Store", exact: true });
  await expect(async () => {
    // Retried: a click before hydration does nothing.
    if ((await categories.getAttribute("aria-expanded")) !== "true") await categories.click();
    await expect(store).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(header.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(store).toHaveAttribute("href", `${origin("store")}/`);
  await expect(header.getByRole("link", { name: "Kitchen", exact: true })).toHaveAttribute(
    "href",
    `${origin("kitchen")}/`,
  );
  await expect(header.getByRole("link", { name: "Trending", exact: true })).toHaveAttribute("href", "#products");
  await page.keyboard.press("Escape");
  await expect(store).toBeHidden();
  await expect(categories).toBeFocused();

  await header.getByRole("button", { name: "Account" }).click();
  // The Makola account pages live on the main site (ADR-051).
  await expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2F");
  await expect(header.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/sign-up");
  // Signed out, nothing offers an account page.
  await expect(header.getByRole("link", { name: "My account" })).toHaveCount(0);
  // A click outside closes it.
  await page.locator("h1").click();
  await expect(header.getByRole("link", { name: "Create account" })).toBeHidden();

  // Sign in opens as a modal over the page, not a new page; Escape closes it.
  await header.getByRole("button", { name: "Account" }).click();
  await header.getByRole("link", { name: "Sign in" }).click();
  const signIn = page.getByRole("dialog", { name: "Sign in" });
  await expect(signIn).toBeVisible();
  await expect(page).toHaveURL(`${origin(null)}/`);
  await expect(signIn.getByLabel("Email")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(signIn).toBeHidden();
});

test("creating an account and resetting a password stay in the modal", async ({ page }) => {
  const header = page.getByRole("banner");
  const createAccount = header.getByRole("link", { name: "Create account", exact: true });
  await expect(async () => {
    await header.getByRole("button", { name: "Account" }).click();
    await expect(createAccount).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await createAccount.click();
  const signUp = page.getByRole("dialog", { name: "Create your account" });
  await expect(signUp.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/terms");

  // Its links change the form, never the page, and the first field takes the focus.
  await signUp.getByRole("link", { name: "Sign in" }).click();
  const signIn = page.getByRole("dialog", { name: "Sign in" });
  await expect(signIn.getByLabel("Email")).toBeFocused();
  await signIn.getByRole("link", { name: "Forgot your password?" }).click();
  const reset = page.getByRole("dialog", { name: "Reset your password" });
  await reset.getByLabel("Email").fill(`nobody-${Date.now()}@example.test`);
  await reset.getByRole("button", { name: "Send reset link" }).click();
  await expect(reset.getByText("If an account uses that address")).toBeVisible();
  await expect(page).toHaveURL(`${origin(null)}/`);

  await reset.getByRole("link", { name: "Back to sign-in" }).click();
  await signIn.getByRole("link", { name: "Create an account" }).click();
  await signUp.getByLabel("First name").fill("Ama");
  await signUp.getByLabel("Last name").fill("Modal");
  await signUp.getByLabel("Email").fill(`lmodal-${Date.now()}@example.test`);
  await signUp.getByLabel("Password").fill("short");
  await signUp.getByRole("button", { name: "Create account" }).click();
  await expect(signUp.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(page).toHaveURL(`${origin(null)}/`);
});

test("Our Restaurant goes to the Kitchen app and Groceries to the Store app", async ({ page }) => {
  await expect(page.getByRole("link", { name: "Our Restaurant" })).toHaveAttribute("href", `${origin("kitchen")}/`);
  await expect(
    page.locator("section", { has: page.locator("h1") }).getByRole("link", { name: "Groceries", exact: true }),
  ).toHaveAttribute("href", `${origin("store")}/`);
});

test("the server renders the store status, so nothing shifts after hydration", async ({ request }) => {
  const html = await (await request.get(`${origin(null)}/`)).text();
  expect(html).toMatch(/Open now · until|Closing soon · until|Closed · opens/);
});

test("store status follows Houston time", async ({ page }) => {
  await expect(page.getByText("Open now · until 9:00 PM")).toBeVisible();

  await page.clock.setFixedTime(new Date("2026-12-19T02:30:00Z")); // Friday 8:30 PM
  await page.reload();
  await expect(page.getByText("Closing soon · until 9:00 PM")).toBeVisible();

  await page.clock.setFixedTime(new Date("2026-12-20T15:00:00Z")); // Sunday 9:00 AM
  await page.reload();
  await expect(page.getByText("Closed · opens today at 11:00 AM")).toBeVisible();
});

test("the poster stays when the video cannot load", async ({ page }) => {
  await page.route(/\/media\/landing\/.*\.(webm|mp4|mov)$/, (route) => route.abort());
  await page.reload();
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.networkState)).toBe(3); // NETWORK_NO_SOURCE
  const poster = page.locator("[data-hero-poster]");
  await expect(poster).toBeVisible();
  await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test("the raw fallback video gets the CSS filter the encodes have baked in", async ({ page }) => {
  await page.route(/\/media\/landing\/hero-blurred-.*$/, (route) => route.abort());
  await page.reload();
  const video = page.locator("video");
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.networkState === 3 || v.readyState >= 1))
    .toBe(true);
  const source = await video.evaluate((v: HTMLVideoElement) => v.currentSrc);
  test.skip(!source.endsWith("/test.mov"), "this browser cannot open the HEVC original");
  await expect(video).toHaveCSS("filter", /blur\(3px\)/);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("turns off transitions and smooth scrolling", async ({ page }) => {
    await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
    await expect(siteHeader(page)).toHaveCSS("transition-duration", "0s");
  });
});

test("the address opens a map window over the page; Google loads only then", async ({ page }) => {
  // A stand-in for Google's map: the test must not depend on the network.
  let asked = 0;
  await page.route("https://www.google.com/maps**", (route) => {
    asked += 1;
    return route.fulfill({ contentType: "text/html", body: "<p>Map</p>" });
  });
  await page.goto("/");
  const pill = page.getByRole("banner").getByRole("link", { name: /Bellfort/ });
  const address = page.getByRole("contentinfo").getByRole("link", { name: /Bellfort/ });
  // The real address stays, for a new tab and before the page has loaded.
  await expect(pill).toHaveAttribute("href", /google\.com\/maps/);
  const map = page.getByRole("dialog", { name: "9051 West Bellfort Ave" });
  await expect(async () => {
    await pill.click({ noWaitAfter: true });
    await expect(map).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(map.locator("iframe")).toHaveAttribute("data-loaded", "true");
  expect(asked).toBe(1);
  await expect(map.getByRole("link", { name: "Directions" })).toHaveAttribute("href", /maps\/dir\/.*Bellfort/);
  await expect(map.getByRole("link", { name: /^Call/ })).toHaveAttribute("href", "tel:+17139954343");
  await page.keyboard.press("Escape");
  await expect(map).toBeHidden();
  await expect(pill).toBeFocused();

  await address.click();
  await expect(map).toBeVisible();
  await map.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("the page stays still behind a window, and scrolls again once it closes", async ({ page }) => {
  await page.route("https://www.google.com/maps**", (route) =>
    route.fulfill({ contentType: "text/html", body: "Map" }),
  );
  await page.goto("/");
  const scrollY = () => page.evaluate(() => window.scrollY);
  const map = page.getByRole("dialog", { name: "9051 West Bellfort Ave" });
  const cart = page.getByRole("dialog", { name: "Your cart" });
  for (const [opener, dialog] of [
    [page.getByRole("banner").getByRole("link", { name: /Bellfort/ }), map],
    [page.getByTestId("cart-button"), cart],
  ] as const) {
    await expect(async () => {
      if (!(await dialog.isVisible())) await opener.click({ noWaitAfter: true });
      await expect(dialog).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const before = await scrollY();
    // Over the dimmed page, not the window itself.
    await page.mouse.move(5, 300);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await scrollY()).toBe(before);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  await page.mouse.wheel(0, 600);
  await expect.poll(scrollY).toBeGreaterThan(100);
});
