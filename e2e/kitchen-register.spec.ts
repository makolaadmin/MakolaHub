import { expect, test } from "@playwright/test";
import {
  cartButton,
  checkoutFromCart,
  expectInCart,
  expectListFollows,
  expectMapWindow,
  expectUnderCart,
} from "./cart-helpers";
import { sql } from "./auth-helpers";
import { FIXED_TIME, IS_LOCAL, origin } from "./env";

/** The Kitchen's menu (ADR-049) inside the marketplace's header, cart and footer (ADR-105, UI_UX §5.7). */

const sidebar = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Menu" });
const dishes = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Dishes" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_TIME);
});

test("the Kitchen has the marketplace's header, cart and footer", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: /^Makola Marketplace/ })).toHaveAttribute("href", `${origin(null)}/`);
  await expect(header.getByRole("link", { name: "Groceries", exact: true })).toHaveAttribute(
    "href",
    `${origin("store")}/`,
  );
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "FAQ" })).toHaveAttribute(
    "href",
    `${origin(null)}/faq`,
  );
  await expectInCart(page, 0);
  await expectMapWindow(page);
  // One logo, the marketplace's (owner request, 2026-12-23).
  await expect(page.getByRole("main").getByText("Deli", { exact: true })).toHaveCount(0);

  // The header's search finds a dish and opens it.
  await header.getByRole("searchbox").fill("goat");
  const results = header.getByRole("list", { name: "Search results" });
  await expect(results).toContainText("Goat Meat Stew");
  await results.getByRole("link", { name: /Goat Meat Stew/ }).click();
  await expect(page.getByRole("dialog", { name: "Goat Meat Stew" })).toBeVisible();
});

test("the sidebar filters the menu by category and keeps it in the URL", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expect(sidebar(page).getByRole("button", { name: "All dishes" })).toHaveAttribute("aria-pressed", "true");

  await sidebar(page).getByRole("button", { name: "Drinks" }).click();
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(`${origin("kitchen")}/#drinks`);
  await expect(dishes(page)).toContainText("Chilled Sobolo");
  await expect(dishes(page)).not.toContainText("Jollof Rice");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Drinks");

  // Chosen from further down, the new dishes start in sight, and nothing changes width.
  await sidebar(page).getByRole("button", { name: "All dishes" }).click();
  const width = (await dishes(page).boundingBox())!.width;
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await sidebar(page).getByRole("button", { name: "Drinks" }).click();
  await expect(dishes(page).getByRole("button", { name: /Chilled Sobolo \$/ })).toBeInViewport({ ratio: 1 });
  expect((await dishes(page).boundingBox())!.width).toBe(width);
});

test("the categories stay just under the header at every height it has, to the very end", async ({ page }) => {
  for (const width of [1366, 900]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto(`${origin("kitchen")}/`);
    await expectInCart(page, 0);
    await expectListFollows(page, sidebar(page));
  }
  // It is all in sight: it never scrolls by itself.
  await page.setViewportSize({ width: 1366, height: 640 });
  expect(await sidebar(page).evaluate((list) => list.scrollHeight - list.clientHeight)).toBe(0);
});

test("a landing category link opens that category", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#soups`);
  await expect(sidebar(page).getByRole("button", { name: "Soups", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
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
  await expectUnderCart(page, card);
  await dishes(page).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 2);
  await expect(page.getByRole("status").getByText("Added to your order")).toHaveCount(1);

  // The card leads to the cart, which is the marketplace's, and to the one checkout.
  await card.getByRole("button", { name: "View cart" }).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toContainText("Chilled Sobolo");
  await page.keyboard.press("Escape");
  await expect(cart).toBeHidden();
  await expect(card).toHaveCount(0);
  await checkoutFromCart(page);
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
});

test("tapping a dish opens it instead of adding it", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/#drinks`);
  // The hash is applied in the browser, so this waits for hydration: a tap before it is lost.
  await expect(sidebar(page).getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await dishes(page)
    .getByRole("button", { name: /Chilled Sobolo \$/ })
    .click();
  await expect(page.getByRole("dialog", { name: "Chilled Sobolo" })).toBeVisible();
  await expectInCart(page, 0);
});

test("a dish with nothing to choose offers Goes well with, added with it in one press", async ({ page }) => {
  // UI_UX §5.8 (K3): other one-tap dishes, other categories first.
  await page.goto(`${origin("kitchen")}/menu/fried-rice`);
  const dialog = page.getByRole("dialog", { name: "Fried Rice" });
  const pairs = dialog.getByRole("region", { name: /^Goes well with/ });
  await expect(pairs.getByRole("button")).toHaveCount(3);
  const suya = pairs.getByRole("button", { name: /^Beef Suya/ });
  await suya.click();
  await expect(suya).toHaveAttribute("aria-pressed", "true");
  const add = dialog.getByRole("button", { name: /^Add to Order/ });
  await expect(add).toContainText("$23.98");
  await add.click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expectInCart(page, 2);

  // A dish with a size to choose has no empty room to fill.
  await page.goto(`${origin("kitchen")}/menu/jollof-rice`);
  await expect(page.getByRole("dialog", { name: "Jollof Rice" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Goes well with/ })).toHaveCount(0);
});

test("the dish window's quantity can be typed in, up to 20", async ({ page }) => {
  // UI_UX §3.6 (owner request 2026-12-24).
  await page.goto(`${origin("kitchen")}/menu/fried-rice`);
  const dialog = page.getByRole("dialog", { name: "Fried Rice" });
  const box = dialog.getByRole("textbox", { name: "Quantity of Fried Rice" });
  await box.fill("3");
  await box.press("Enter");
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText("$38.97");
  await box.fill("25");
  await box.press("Enter");
  await expect(box).toHaveValue("20");
  await expect(dialog.getByRole("alert")).toHaveText("You can add up to 20 at a time.");
  // Escape puts the number back and leaves the window open.
  await box.fill("9");
  await box.press("Escape");
  await expect(box).toHaveValue("20");
  await expect(dialog).toBeVisible();
  await expectInCart(page, 0);
});

test("the dish dialog: choices update the total, and Escape, × or the backdrop close it", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expect(sidebar(page).getByRole("button", { name: "All dishes" })).toHaveAttribute("aria-pressed", "true");
  const dish = dishes(page).getByRole("button", { name: /Jollof Rice from/ });
  await dish.click();
  const dialog = page.getByRole("dialog", { name: "Jollof Rice" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Protein/ })).toContainText("Chicken");
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText("$12.99");

  // Prices as the window shows them: the owner sets them in Admin.
  const cents = async (name: string) => {
    const text = await dialog.locator("label").filter({ hasText: name }).textContent();
    return Math.round(Number(/\$([\d.]+)/.exec(text ?? "")?.[1] ?? 0) * 100);
  };
  const each = (await cents("Large")) + (await cents("Fish"));
  // One group is open at a time; a folded one says what is chosen.
  const size = dialog.getByRole("button", { name: /^Size/ });
  const protein = dialog.getByRole("button", { name: /^Protein/ });
  // Its own height: the box on the screen is still growing while the window opens.
  const tall = () => dialog.evaluate((node) => (node as HTMLElement).offsetHeight);
  const height = await tall();
  await expect(size).toHaveAttribute("aria-expanded", "true");
  await dialog.getByText("Large", { exact: true }).click();
  await protein.click();
  await expect(size).toHaveAttribute("aria-expanded", "false");
  await expect(size).toContainText("Large");
  await dialog.getByText("Fish", { exact: true }).click();
  await expect(protein).toContainText("Fish");
  expect(await tall()).toBe(height);
  await dialog.getByRole("button", { name: "Increase quantity" }).click();
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toContainText(
    `$${((each * 2) / 100).toFixed(2)}`,
  );

  // A needed choice has an asterisk, and every choice wraps inside the window.
  await expect(protein).toContainText("*");
  await expect(dialog.getByRole("radiogroup", { name: "Protein (required)" })).toBeVisible();
  const frame = (await dialog.boundingBox())!;
  expect(height).toBeLessThanOrEqual(476);
  for (const label of await dialog.locator("label:visible").all()) {
    const box = (await label.boundingBox())!;
    expect(box.x + box.width).toBeLessThan(frame.x + frame.width);
  }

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
  await expectInCart(page, 0);
});

test("an optional add-on comes off again: a second press or the space bar", async ({ page }) => {
  test.skip(!IS_LOCAL, "adds an add-on group in the local database");
  const name = `Extra ${Date.now().toString(36)}`;
  const offering = `select o.id, o.division_id from public.division_offerings o
    join public.products p on p.id = o.product_id
    join public.divisions d on d.id = o.division_id
    where p.slug = 'jollof-rice' and d.code = 'kitchen'`;
  try {
    await sql(
      `with o as (${offering}),
         g as (insert into public.modifier_groups (division_id, name, min_select, max_select)
               select division_id, $1, 0, 1 from o returning id),
         c as (insert into public.modifier_options (group_id, name, price_delta_cents, sort_order)
               select g.id, x.name, 100, x.n from g, (values ('Coleslaw', 1), ('Plantain', 2)) x(name, n))
       insert into public.offering_modifier_groups (offering_id, group_id, sort_order)
       select o.id, g.id, 90 from o, g`,
      [name],
    );
    await page.goto(`${origin("kitchen")}/`);
    await dishes(page)
      .getByRole("button", { name: /Jollof Rice from/ })
      .click();
    const dialog = page.getByRole("dialog", { name: "Jollof Rice" });
    const group = dialog.getByRole("button", { name: new RegExp(`^${name}`) });
    const total = dialog.getByRole("button", { name: /^Add to Order/ });
    await group.click();
    const box = dialog.getByRole("group", { name }).getByRole("checkbox", { name: /Coleslaw/ });
    const other = dialog.getByRole("group", { name }).getByRole("checkbox", { name: /Plantain/ });
    await box.click();
    await expect(box).toBeChecked();
    await expect(total).toContainText("$13.99");
    // One at most: the other takes its place.
    await other.click();
    await expect(box).not.toBeChecked();
    await expect(group).toContainText("Plantain");
    await other.click();
    await expect(other).not.toBeChecked();
    await expect(group).toContainText("None");
    await expect(total).toContainText("$12.99");
    await box.press("Space");
    await expect(box).toBeChecked();
    await box.press("Space");
    await expect(box).not.toBeChecked();
  } finally {
    await sql(
      `delete from public.offering_modifier_groups where group_id in
      (select id from public.modifier_groups where name = $1)`,
      [name],
    );
    await sql(
      `delete from public.modifier_options where group_id in
      (select id from public.modifier_groups where name = $1)`,
      [name],
    );
    await sql(`delete from public.modifier_groups where name = $1`, [name]);
  }
});

test("the heart saves a dish and Favorites lists it; a second press goes back to every dish", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expectInCart(page, 0);
  const chip = page.getByRole("button", { name: "Favorites", exact: true });
  await chip.click();
  await expect(dishes(page)).toContainText("No favorites yet.");

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  const heart = dishes(page).getByRole("button", { name: "Save Beef Suya to Favorites" });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Favorites");
  await expect(sidebar(page).getByRole("button", { pressed: true })).toHaveCount(0);
  await expect(dishes(page)).toContainText("Beef Suya");
  await expect(dishes(page)).not.toContainText("Jollof Rice");

  // The address keeps it.
  await page.reload();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await sidebar(page).getByRole("button", { name: "All dishes" }).click();
  await expect(dishes(page)).toContainText("Jollof Rice");
});

test("Popular narrows the menu, also inside a category", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/`);
  await expectInCart(page, 0);
  const popular = page.getByRole("button", { name: "Popular", exact: true });
  await popular.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Popular dishes");
  await expect(dishes(page)).toContainText("Jollof Rice");
  await expect(dishes(page)).not.toContainText("Goat Light Soup");
  await sidebar(page).getByRole("button", { name: "Soups", exact: true }).click();
  await expect(popular).toHaveAttribute("aria-pressed", "false");
  await expect(dishes(page)).toContainText("Goat Light Soup");
});

test("signed out, the account menu opens sign-in as a modal over the menu, as on the main site", async ({
  page,
  browser,
}) => {
  // An account to sign in with, made in its own browser.
  const email = `kmodal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const maker = await browser.newContext();
  const signUp = await maker.newPage();
  await signUp.goto(`${origin("kitchen")}/sign-up`);
  await signUp.getByLabel("First name").fill("Esi");
  await signUp.getByLabel("Last name").fill("Modal");
  await signUp.getByLabel("Email").fill(email);
  await signUp.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await signUp.getByRole("button", { name: "Create account" }).click();
  await expect(signUp).toHaveURL(`${origin("kitchen")}/account`);
  await maker.close();

  const account = page.getByRole("banner").getByRole("button", { name: /Account/ });
  const openSignIn = async () => {
    const link = page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true });
    await account.click();
    await link.click();
  };
  await page.goto(`${origin("kitchen")}/`);
  await expectInCart(page, 0);
  await openSignIn();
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

  // The terms are on the main site, not on the Kitchen's address.
  await dialog.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "terms" })).toHaveAttribute(
    "href",
    `${origin(null)}/terms`,
  );
  await page.keyboard.press("Escape");
  await openSignIn();

  // A wrong password is said inside the dialog; Escape closes it.
  await dialog.getByLabel("Email").fill(email);
  const password = dialog.getByRole("textbox", { name: "Password" });
  await password.fill("not-the-password");
  // The eye shows and hides it, the field keeps the focus, and sending the form hides it again.
  await expect(password).toHaveAttribute("type", "password");
  await dialog.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toBeFocused();
  await dialog.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await dialog.getByRole("button", { name: "Show password" }).click();
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(dialog.getByText("The email or password is incorrect.")).toBeVisible();
  await expect(password).toHaveAttribute("type", "password");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Signing in comes back to the menu, and the header greets the customer.
  await openSignIn();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(account).toHaveAccessibleName("Hi, Esi, Account");
  await expect(page).toHaveURL(`${origin("kitchen")}/`);
  await account.click();
  await page.getByRole("banner").getByRole("link", { name: "My account" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await expect(page.getByRole("main").getByText(email)).toBeVisible();
});

test("sign-in is under the same header, whose Restaurant link leads back to the menu", async ({ page }) => {
  await page.goto(`${origin("kitchen")}/sign-in`);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(cartButton(page)).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Restaurant" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/`);
  await expect(dishes(page)).toBeVisible();
});

test("on a phone the categories are one row over the dishes, and there is one cart", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin("kitchen")}/`);
  await expectInCart(page, 0);
  const all = (await sidebar(page).getByRole("button", { name: "All dishes" }).boundingBox())!;
  const next = (await sidebar(page).getByRole("button").nth(1).boundingBox())!;
  expect(next.y).toBe(all.y);
  // The red bar is one line, with the longest hours there are too.
  const bar = page.getByRole("link", { name: /^Call us \(\d{3}\)/ }).locator("..");
  expect((await bar.boundingBox())!.height).toBe(38);
  await page.setViewportSize({ width: 360, height: 780 });
  const fits = await page
    .locator('a[href="#visit"]')
    .first()
    .evaluate((link) => {
      link.lastElementChild!.textContent = "Closed · opens Wednesday at 11:00 AM";
      return { right: link.getBoundingClientRect().right, height: link.parentElement!.offsetHeight };
    });
  expect(fits.right).toBeLessThanOrEqual(360 - 16);
  expect(fits.height).toBe(38);
  await expect(page.getByRole("navigation", { name: "Quick links" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Cart/ })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await sidebar(page).getByRole("button", { name: "Drinks" }).click();
  await expect(dishes(page)).toContainText("Chilled Sobolo");
  await expect(dishes(page)).not.toContainText("Jollof Rice");
});
