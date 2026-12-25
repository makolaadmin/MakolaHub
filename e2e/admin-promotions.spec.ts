import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { checkoutFromCart, expectInCart } from "./cart-helpers";

/**
 * Promotions (M3.5, FR-M-10, FR-C-23, ADR-079). The Kitchen manager, with the
 * authenticator code, makes an offer on Chilled Sobolo, a $5 promo code and a menu
 * banner; the menu shows the banner and the offer; the website checkout takes the code
 * (it saves more than the offer). Kitchen staff see promotions read-only. Every row the
 * spec makes is deleted afterwards.
 */

test.describe.configure({ mode: "serial" });

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const tag = Date.now().toString(36).toUpperCase().slice(-6);
const OFFER = `E2E deal ${tag}`;
const CODE = `E2E${tag}`;
const BANNER = `E2E banner ${tag}`;
let manager: Page;
let restore: (() => Promise<void>) | undefined;

const resetMfa = () =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );

async function cleanUp() {
  await sql("delete from public.offer_targets t using public.offers o where o.id = t.offer_id and o.label = $1", [
    OFFER,
  ]);
  await sql("delete from public.offers where label = $1", [OFFER]);
  await sql("delete from public.promo_codes where code = $1", [CODE]);
  await sql("delete from public.promo_banners where title = $1", [BANNER]);
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  restore = await openAllDay([OUTLET]);
  await resetMfa();
  manager = await (await browser.newContext()).newPage();
  await signInStaff(manager, "admin", "kmanager", "/promotions");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/promotions`);
});

test.afterAll(async () => {
  await manager?.context().close();
  await restore?.();
  await cleanUp();
  await resetMfa();
});

test("the manager makes an offer on one dish", async () => {
  await expect(manager.getByRole("heading", { level: 1, name: "Promotions" })).toBeVisible();
  const panel = manager.getByRole("dialog", { name: "New offer" });
  // Retried: a click before hydration is lost.
  await expect(async () => {
    await manager.getByRole("button", { name: "New offer" }).click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByLabel("Name").fill(OFFER);
  await panel.getByLabel("Percent off").fill("20");
  await panel.getByRole("radio", { name: "Dishes", exact: true }).click();
  const search = panel.getByRole("searchbox", { name: "Search dishes" });
  if (await search.count()) await search.fill("Sobolo");
  await panel.getByRole("checkbox", { name: "Chilled Sobolo" }).check();
  await panel.getByRole("button", { name: "Create offer" }).click();
  await expect(panel).toBeHidden();
  const row = manager.getByRole("row").filter({ hasText: OFFER });
  await expect(row).toContainText("20% off");
  await expect(row.getByRole("switch", { name: `${OFFER} on` })).toBeChecked();
});

test("the manager makes a $5 promo code and a menu banner", async () => {
  await manager.getByRole("radio", { name: /^Promo codes/ }).click();
  await manager.getByRole("button", { name: "New code" }).click();
  const codePanel = manager.getByRole("dialog", { name: "New promo code" });
  await codePanel.getByRole("textbox", { name: "Code", exact: true }).fill(CODE.toLowerCase());
  await codePanel.getByRole("radio", { name: "$ off" }).click();
  await codePanel.getByLabel("Amount off").fill("5");
  await codePanel.getByRole("button", { name: "Create code" }).click();
  await expect(codePanel).toBeHidden();
  await expect(manager.getByRole("row").filter({ hasText: CODE })).toContainText("$5.00 off");

  await manager.getByRole("radio", { name: /^Banners/ }).click();
  await manager.getByRole("button", { name: "New banner" }).click();
  const bannerPanel = manager.getByRole("dialog", { name: "New banner" });
  await bannerPanel.getByRole("textbox", { name: "Headline" }).fill(BANNER);
  await bannerPanel.getByRole("textbox", { name: "Text" }).fill("Cold drinks, all week.");
  await bannerPanel.getByRole("button", { name: "Create banner" }).click();
  await expect(bannerPanel).toBeHidden();
  await expect(manager.getByRole("row").filter({ hasText: BANNER })).toBeVisible();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await manager.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("switching tabs moves nothing, and a problem shows under its field without growing the panel", async () => {
  // Each tab has one row now (from the tests above): the same places in all three.
  const places = () =>
    manager.evaluate(() =>
      [...document.querySelectorAll("#main header button, [role=radio], #promo-panel, #promo-panel th")].map((el) => {
        const { x, y, width } = el.getBoundingClientRect();
        return [x, y, width].map(Math.round);
      }),
    );
  await manager.getByRole("radio", { name: /^Offers/ }).click();
  const offers = await places();
  for (const name of [/^Promo codes/, /^Banners/]) {
    await manager.getByRole("radio", { name }).click();
    expect(await places()).toEqual(offers);
  }

  await manager.getByRole("radio", { name: /^Offers/ }).click();
  const panel = manager.getByRole("dialog", { name: "New offer" });
  // Retried: a click before hydration is lost.
  await expect(async () => {
    await manager.getByRole("button", { name: "New offer" }).click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const height = () => panel.locator("[data-panel-body]").evaluate((el) => el.scrollHeight);
  const before = await height();

  // The dates are Makola's own fields: a calendar and a list of times, or typed.
  const starts = panel.getByLabel(/^Starts/);
  const startTime = panel.getByRole("combobox", { name: "Start time" });
  const ends = panel.getByLabel(/^Ends/);
  const calendar = manager.getByRole("dialog", { name: /^[A-Z][a-z]+ \d{4}$/ });
  await expect(startTime).toBeDisabled();
  await starts.fill("1/5/2027");
  await expect(startTime).toHaveValue("12:00 AM");
  await startTime.click();
  await manager.getByRole("option", { name: "9:15 AM" }).click();
  await expect(startTime).toHaveValue("9:15 AM");
  await ends.click();
  await expect(calendar).toContainText("January 2027");
  // Not before the start; Escape closes the calendar, not the panel.
  await expect(calendar.getByRole("button", { name: /January 4, 2027/ })).toBeDisabled();
  await manager.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
  await expect(panel).toBeVisible();
  await ends.press("ArrowDown");
  await manager.keyboard.press("ArrowRight");
  await manager.keyboard.press("Enter");
  await expect(ends).toHaveValue("Jan 6, 2027");
  await expect(panel.getByRole("combobox", { name: "End time" })).toHaveValue("11:59 PM");
  // What cannot be read goes back to the last date.
  await ends.fill("someday");
  await ends.blur();
  await expect(ends).toHaveValue("Jan 6, 2027");
  expect(await height()).toBe(before);
  await panel.getByRole("button", { name: "Create offer" }).click();
  await expect(panel.getByText("Enter a name")).toBeVisible();
  await expect(panel.getByLabel("Name")).toBeFocused();
  expect(await height()).toBe(before);
  await panel.getByLabel("Name").fill("Lunch");
  await expect(panel.getByText("Enter a name")).toBeHidden();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel).toBeHidden();
});

test("the rewards card says what the numbers give, and a problem moves nothing", async () => {
  await manager.goto(`${origin("admin")}/kitchen/rewards`);
  const card = manager.getByRole("region", { name: "Rewards settings" });
  await expect(card).toBeVisible();
  const height = () => card.evaluate((el) => el.getBoundingClientRect().height);
  const before = await height();
  const rate = card.getByLabel("Points per $1");
  await expect(async () => {
    await rate.fill("0");
    await expect(card.getByText("From 1 to 100")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
  expect(await height()).toBe(before);
  await rate.fill("2");
  await expect(card.getByText(/^Spend \$.* off$/)).toBeVisible();
  const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
  // Nothing is saved: the page is left as it was.
});

test("the menu shows the banner and the offer, and checkout takes the code", async ({ page }) => {
  await page.goto(origin("kitchen"));
  const banners = page.getByRole("region", { name: "What's on" });
  await expect(banners).toContainText(BANNER);
  await expect(page.getByRole("region", { name: "Dishes" })).toContainText(OFFER);

  // A click after hydration: the category filter answers, then the dish is added.
  const drinks = page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" });
  await expect(async () => {
    await drinks.click();
    await expect(drinks).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(drinks).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await checkoutFromCart(page);
  await expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Your order/ })).toContainText(OFFER);

  await page.getByRole("button", { name: "Add a promo code" }).click();
  await page.getByLabel("Promo code").fill(CODE.toLowerCase());
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText(`${CODE} applied`)).toBeVisible();
  await expect(page.getByText(`Code ${CODE}`)).toBeVisible();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("Kitchen staff see promotions read-only", async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff, "admin", "kstaff", "/promotions");
  await expect(staff.getByRole("heading", { level: 1, name: "Promotions" })).toBeVisible();
  await expect(staff.getByText("View only")).toBeVisible();
  await expect(staff.getByRole("button", { name: "New offer" })).toHaveCount(0);
  await expect(staff.getByRole("row").filter({ hasText: OFFER })).toBeVisible();
  await staff.context().close();
});
