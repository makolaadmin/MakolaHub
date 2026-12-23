import { expect, test } from "@playwright/test";
import { FIXED_TIME, origin } from "./env";

/** The Kitchen menu register (ADR-049, UI_UX §5.5): storefront sidebar plus the POS register layout. */

const sidebar = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Menu" });
const dishes = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Dishes" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
});

test("the sidebar filters the menu by category and keeps it in the URL", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expect(sidebar(page).getByRole("button", { name: "Home" })).toHaveAttribute("aria-pressed", "true");

  await sidebar(page).getByRole("button", { name: "Drinks" }).click();
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(`${origin("kitchen")}/#drinks`);
  await expect(dishes(page)).toContainText("Chilled Sobolo");
  await expect(dishes(page)).not.toContainText("Jollof Rice");
});

test("a landing category link opens that category", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#soups`);
  await expect(sidebar(page).getByRole("button", { name: "Soups" })).toHaveAttribute("aria-pressed", "true");
  await expect(dishes(page)).toContainText("Goat Light Soup");
});

test("the round + adds a dish with nothing to choose in one tap, and quick taps all count", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#drinks`);
  // The hash is applied in the browser, so this waits for hydration: a tap before it is lost.
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await dishes(page).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  // One confirmation card, never a stack: tapping again replaces it.
  const card = page.getByRole("status").filter({ hasText: "Added to your order" });
  // The card waits for the server; the dev server can be slow while other specs run.
  await expect(card).toContainText("Chilled Sobolo", { timeout: 15_000 });
  await dishes(page).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expect(page.getByText("Order Cart (2)")).toBeVisible();
  await expect(page.getByRole("status").getByText("Added to your order")).toHaveCount(1);
  await expect(page.getByText("Order Cart (2)")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Checkout/ })).toBeEnabled();
});

test("search narrows the dishes", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await page.getByRole("searchbox", { name: "Search dishes" }).fill("goat");
  await expect(dishes(page)).toContainText("Goat Meat Stew");
  await expect(dishes(page)).not.toContainText("Fried Rice");
});

test("tapping a dish opens it instead of adding it", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#drinks`);
  // The hash is applied in the browser, so this waits for hydration: a tap before it is lost.
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await dishes(page)
    .getByRole("button", { name: /Chilled Sobolo \$/ })
    .click();
  await expect(page.getByRole("dialog", { name: "Chilled Sobolo" })).toBeVisible();
  await expect(page.getByText("Order Cart (0)")).toBeVisible();
});

test("the dish dialog: choices update the total, and Escape, × or the backdrop close it", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expect(sidebar(page).getByRole("button", { name: "Home" })).toHaveAttribute("aria-pressed", "true");
  const dish = dishes(page).getByRole("button", { name: /Jollof Rice from/ });
  await dish.click();
  const dialog = page.getByRole("dialog", { name: "Jollof Rice" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Chicken/ })).toBeChecked();
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText("$12.99");

  await dialog.getByText("Large").click();
  await dialog.getByText("Fish").click();
  await dialog.getByRole("button", { name: "Increase quantity" }).click();
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText("$35.98");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(dish).toBeFocused();

  await dish.click();
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText("$12.99");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await dish.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(10, 450);
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Order Cart (0)")).toBeVisible();
});

test("the heart saves a dish and the Favorites chip lists it", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  const chip = dishes(page).getByRole("button", { name: "Favorites", exact: true });
  await chip.click();
  await expect(dishes(page)).toContainText("No favorites yet.");

  await dishes(page).getByRole("button", { name: "All Items" }).click();
  const heart = dishes(page).getByRole("button", { name: "Save Beef Suya to Favorites" });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(sidebar(page).getByRole("button", { name: "Favorites" })).toHaveAttribute("aria-pressed", "true");
  await expect(sidebar(page).getByRole("button", { name: "Home" })).toHaveAttribute("aria-pressed", "false");
  await expect(dishes(page)).toContainText("Beef Suya");
  await expect(dishes(page)).not.toContainText("Jollof Rice");

  await page.reload();
  await expect(dishes(page).getByRole("button", { name: "Save Beef Suya to Favorites" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Account pressed before the site knows who is signed in still opens the modal", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  const asked = page.waitForRequest((r) => r.url().endsWith("/api/me"));
  await page.route("**/api/me", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${origin("kitchen")}/`);
  await asked;
  await page.getByRole("complementary").getByRole("link", { name: "Account", exact: true }).click();
  answer();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveURL(`${origin("kitchen")}/`);
});

test("signed out, Account opens sign-in as a modal over the menu (like the main site)", async ({ page, browser }) => {
  // An account to sign in with, made in its own browser.
  const email = `kmodal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const maker = await browser.newContext();
  const signUp = await maker.newPage();
  await signUp.goto(`${origin("kitchen")}/sign-up`);
  await signUp.getByLabel("First name").fill("Esi");
  await signUp.getByLabel("Last name").fill("Modal");
  await signUp.getByLabel("Email").fill(email);
  await signUp.getByLabel("Password").fill("customer-pass-1");
  await signUp.getByRole("button", { name: "Create account" }).click();
  await expect(signUp).toHaveURL(`${origin("kitchen")}/account`);
  await maker.close();

  const signedOut = page.waitForResponse((r) => r.url().endsWith("/api/me"));
  await page.goto(`${origin("kitchen")}/`);
  await signedOut;
  const account = page.getByRole("complementary").getByRole("link", { name: "Account", exact: true });
  // The real address stays, for a new tab and before the page has loaded.
  await expect(account).toHaveAttribute("href", "/account");
  await account.click();
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(`${origin("kitchen")}/`);
  // Customer sign-in never mentions staff (owner request, 2026-12-22).
  await expect(dialog.getByText(/staff/i)).toHaveCount(0);

  // Google appears here exactly when the sign-in page shows it (MAKOLA_GOOGLE_SIGN_IN).
  const page2 = await page.context().newPage();
  await page2.goto(`${origin("kitchen")}/sign-in`);
  const onPage = await page2.getByRole("button", { name: "Continue with Google" }).count();
  await expect(page2.getByText(/staff/i)).toHaveCount(0);
  await page2.close();
  await expect(dialog.getByRole("button", { name: "Continue with Google" })).toHaveCount(onPage);

  // A wrong password is said inside the dialog; Escape closes it.
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill("not-the-password");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog.getByText("The email or password is incorrect.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Signing in goes to the account.
  await account.click();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill("customer-pass-1");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await expect(page.getByText(email)).toBeVisible();

  // Signed in, Account is a plain link again.
  const signedIn = page.waitForResponse((r) => r.url().endsWith("/api/me"));
  await page.goto(`${origin("kitchen")}/`);
  await signedIn;
  await account.click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await expect(page.getByRole("dialog", { name: "Sign in" })).toHaveCount(0);
});

test("sign-in keeps the Kitchen sidebar, and its links lead back into the menu", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/sign-in`);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // Account sits at the foot of the sidebar (owner request, 2026-12-22), not in the top bar.
  await expect(page.getByRole("link", { name: "Account", exact: true })).toHaveCount(1);
  const account = page.getByRole("complementary").getByRole("link", { name: "Account", exact: true });
  await expect(account).toHaveAttribute("aria-current", "page");
  const box = (await account.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan((page.viewportSize()?.height ?? 0) - 80);

  await sidebar(page).getByRole("link", { name: "Drinks" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/#drinks`);
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await expect(dishes(page)).toContainText("Chilled Sobolo");

  await page.goto(`${origin("kitchen")}/sign-in`);
  await sidebar(page).getByRole("link", { name: "Favorites" }).click();
  await expect(dishes(page).getByRole("button", { name: "Favorites", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("on phones the tab bar is on every Kitchen page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin("kitchen")}/sign-in`);
  const tabs = page.getByRole("navigation", { name: "Quick links" });
  await expect(tabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Search" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/`);
  await expect(page.getByRole("searchbox", { name: "Search dishes" })).toBeFocused();
  await expect(dishes(page).getByRole("button", { name: "All", exact: true })).toBeVisible();
});
