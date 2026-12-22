import { expect, test, type Page } from "@playwright/test";
import { FIXED_TIME, origin } from "./env";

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

test("search filters cards live and shows the empty message", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Search products" });
  // Search for a word from the first card, so the test holds whatever is Featured.
  const word = ((await cards(page).first().innerText()).split("\n").find((l) => l.trim().length > 3) ?? "")
    .trim()
    .split(/\s+/)[0]!
    .toLowerCase();
  const matching = (await cards(page).allInnerTexts()).filter((t) => t.toLowerCase().includes(word)).length;
  await search.fill(word);
  await expect(cards(page)).toHaveCount(matching);
  for (const text of await cards(page).allInnerTexts()) expect(text.toLowerCase()).toContain(word);
  await search.fill("zzzz");
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText("No matching items found. Try another filter or search.")).toBeVisible();
  await search.fill("");
  await expect(cards(page)).toHaveCount(8);
});

test("product cards and category tiles open the division's site; the landing page has no add-to-cart", async ({
  page,
}) => {
  const dish = (await kitchenCard(page).getAttribute("href"))!;
  expect(dish.startsWith(`${origin("kitchen")}/menu/`)).toBe(true);
  expect((await storeCard(page).getAttribute("href"))!.startsWith(`${origin("store")}/products/`)).toBe(true);
  await expect(page.locator("#categories").getByRole("link", { name: /Meat & fish/ })).toHaveAttribute(
    "href",
    `${origin("store")}/#meat-fish`,
  );
  await expect(page.locator("#products").getByRole("button", { name: /add|basket/i })).toHaveCount(0);

  await kitchenCard(page).click();
  await expect(page).toHaveURL(dish);
  // The Kitchen opens on its menu register with the dish's options dialog open.
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("one cart across the sites: an item added on the Kitchen shows on the landing page", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/menu/jollof-rice`);
  await page
    .getByRole("dialog", { name: "Jollof Rice" })
    .getByRole("button", { name: /^Add to Order/ })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Added to your order" })).toContainText("Jollof Rice");
  await expect(page.getByText("Order Cart (1)")).toBeVisible();

  await page.goto(`${origin(null)}/`);
  const cart = page.getByRole("banner").getByTestId("cart-button");
  await expect(cart).toHaveAccessibleName("Cart, 1 item");
  await cart.click();
  const panel = page.getByRole("dialog", { name: "Your cart" });
  await expect(panel.getByRole("region", { name: "Makola Kitchen" })).toContainText("Jollof Rice");
  await expect(panel).toContainText("$12.99");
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
  await scrollTo(page, 150);
  await scrollTo(page, 1400);
  await expect(navRow(page)).toBeHidden();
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
