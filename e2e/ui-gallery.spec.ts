import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { origin } from "./env";

/**
 * UI primitives (M1.7, UI_UX §6–7): the component gallery on admin./_gallery.
 * axe (WCAG 2.2 A/AA) runs on each design language, and the keyboard and
 * screen-reader contract of each interactive primitive is checked through
 * roles, names and focus, never through class names.
 */

const GALLERY = `${origin("admin")}/_gallery`;
const THEMES = ["admin", "storefront", "pos", "pos-dark"] as const;
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page) {
  await page.goto(GALLERY);
  await expect(page.getByRole("heading", { level: 1, name: "Component gallery" })).toBeVisible();
}

const section = (page: Page, id: (typeof THEMES)[number]) => page.locator(`section#${id}`);

test("the gallery is a staff-host page only", async ({ page }) => {
  for (const subdomain of [null, "kitchen", "store", "pos"]) {
    const response = await page.goto(`${origin(subdomain)}/_gallery`);
    expect(response?.status(), `${subdomain ?? "landing"} /_gallery`).toBe(404);
  }
  const response = await page.goto(GALLERY);
  expect(response?.status()).toBe(200);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

for (const id of THEMES) {
  test(`${id}: no axe violations (WCAG 2.2 AA)`, async ({ page }) => {
    await open(page);
    const results = await new AxeBuilder({ page }).include(`section#${id}`).withTags(WCAG).analyze();
    const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    expect(summary).toEqual([]);
  });
}

test("page landmarks and headings pass axe", async ({ page }) => {
  await open(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  for (const title of ["Makola Admin", "Makola Storefront", "Makola Flat POS · Light", "Makola Flat POS · Dark"]) {
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  }
});

test.describe("keyboard and screen-reader contract", () => {
  let admin: Locator;
  test.beforeEach(async ({ page }) => {
    await open(page);
    admin = section(page, "admin");
  });

  test("Dialog: focus moves in, Escape closes, focus returns", async ({ page }) => {
    const trigger = admin.getByRole("button", { name: "Edit item", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Edit item" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription("Changes apply to this division only.");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    // Tab stays inside the modal.
    for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("ConfirmDialog: the safe choice has focus; confirm acts once", async ({ page }) => {
    const trigger = admin.getByRole("button", { name: "Clear order", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Clear this order?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Keep order" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await dialog.getByRole("button", { name: "Clear order" }).click();
    await expect(dialog).toBeHidden();
    await expect(admin.getByText("Last menu action: Cleared")).toBeVisible();
  });

  test("Menu: arrows, Home/End, Escape and selection", async ({ page }) => {
    const trigger = admin.getByRole("button", { name: "More actions for Jollof Rice" });
    await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "More actions for Jollof Rice" });
    await expect(menu).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Duplicate" })).toBeFocused();
    await page.keyboard.press("End");
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeFocused();
    await page.keyboard.press("Home");
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("ArrowUp"); // opens on the last item
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(admin.getByText("Last menu action: Delete")).toBeVisible();
  });

  test("SegmentedControl: one tab stop, arrows move and select", async ({ page }) => {
    const group = admin.getByRole("radiogroup", { name: "Order type" });
    const pickup = group.getByRole("radio", { name: "Pickup" });
    const delivery = group.getByRole("radio", { name: "Delivery" });
    await expect(pickup).toHaveAttribute("aria-checked", "true");
    await expect(delivery).toHaveAttribute("tabindex", "-1");
    await pickup.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(delivery).toBeFocused();
    await expect(delivery).toHaveAttribute("aria-checked", "true");
    await expect(pickup).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("End");
    await expect(pickup).toBeFocused();
    await expect(pickup).toHaveAttribute("aria-checked", "true");
  });

  test("Chip: toggle state is exposed with aria-pressed", async () => {
    const group = admin.getByRole("group", { name: "Filter by category" });
    const all = group.getByRole("button", { name: /All Items/ });
    const drinks = group.getByRole("button", { name: /Drinks/ });
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await drinks.press("Enter");
    await expect(drinks).toHaveAttribute("aria-pressed", "true");
    await expect(all).toHaveAttribute("aria-pressed", "false");
  });

  test("OptionTile: native radios and checkboxes inside a named group", async ({ page }) => {
    const protein = admin.getByRole("group", { name: /Protein/ });
    const chicken = protein.getByRole("radio", { name: /Chicken/ });
    await expect(chicken).toBeChecked();
    await expect(protein.getByRole("radio", { name: /Goat/ })).toBeDisabled();
    await chicken.focus();
    await page.keyboard.press("ArrowDown");
    await expect(protein.getByRole("radio", { name: /Beef/ })).toBeChecked();
    await expect(chicken).not.toBeChecked();

    const extras = admin.getByRole("group", { name: /Extras/ });
    const egg = extras.getByRole("checkbox", { name: /Boiled egg/ });
    await egg.focus();
    await page.keyboard.press("Space");
    await expect(egg).toBeChecked();
    await expect(extras.getByRole("checkbox", { name: /Fried plantain/ })).toBeChecked();
  });

  test("Switch: role switch, described by its hint, Space toggles", async ({ page }) => {
    const toggle = admin.getByRole("switch", { name: "Online ordering" });
    await expect(toggle).toBeChecked();
    await expect(toggle).toHaveAccessibleDescription("Customers can order from the Kitchen site.");
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).not.toBeChecked();
  });

  test("Field: label, hint, required and error are announced", async () => {
    const name = admin.getByRole("textbox", { name: /Product name/ });
    await expect(name).toHaveAttribute("aria-required", "true");
    await expect(admin.getByRole("textbox", { name: /Price/ })).toHaveAccessibleDescription(
      "Division price before tax.",
    );
    const email = admin.getByRole("textbox", { name: /Email/ });
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAccessibleDescription(/Enter an email address/);
    await expect(admin.getByRole("combobox", { name: "Fulfillment" })).toHaveValue("pickup");
  });

  test("QuantityStepper: named buttons and a live count", async () => {
    const stepper = admin.getByRole("group", { name: "Quantity of Jollof Rice" });
    const decrease = stepper.getByRole("button", { name: /Decrease/ });
    await expect(decrease).toBeDisabled();
    await stepper.getByRole("button", { name: /Increase/ }).click();
    await expect(stepper.locator("output")).toHaveText("2");
    await expect(stepper.locator("output")).toHaveAttribute("aria-live", "polite");
    await expect(decrease).toBeEnabled();
  });

  test("Toast, Spinner and IconButton are announced", async () => {
    await admin.getByRole("button", { name: "Show toast" }).click();
    await expect(admin.getByRole("status").filter({ hasText: "Added Jollof Rice to the order" })).toBeVisible();
    await expect(admin.getByRole("status").filter({ hasText: "Loading orders" })).toHaveCount(1);
    await expect(admin.getByRole("button", { name: "Edit Jollof Rice" })).toBeVisible();
    await expect(admin.getByRole("button", { name: "Saving…" })).toHaveAttribute("aria-busy", "true");
    await expect(admin.getByRole("table", { name: "Recent orders" })).toBeVisible();
  });
});

test.describe("POS register shell", () => {
  for (const id of ["pos", "pos-dark"] as const) {
    test(`${id}: tiles, cart lines and the Checkout button`, async ({ page }) => {
      await open(page);
      const pos = section(page, id);
      const cart = pos.getByRole("region", { name: /Order Cart \(1\)/ });
      await expect(cart).toBeVisible();

      await pos.getByRole("button", { name: /Bottled Water.*\$1\.50/ }).click();
      await expect(pos.getByRole("region", { name: /Order Cart \(2\)/ })).toBeVisible();
      await expect(pos.getByRole("status").filter({ hasText: "Added Bottled Water (Kitchen)" })).toBeVisible();

      const soldOut = pos.getByRole("button", { name: /Grilled Chicken/ });
      await expect(soldOut).toHaveAttribute("aria-disabled", "true");

      await pos.getByRole("radio", { name: "Store" }).click();
      await expect(pos.getByRole("button", { name: /Bottled Water.*\$1\.00/ })).toBeVisible();
      await expect(pos.getByRole("button", { name: /Jollof Rice.*\$12\.99/ })).toHaveCount(0);

      await pos.getByRole("button", { name: "Remove Bottled Water" }).click();
      await expect(pos.getByRole("region", { name: /Order Cart \(1\)/ })).toBeVisible();

      await pos.getByRole("button", { name: "Clear", exact: true }).click();
      const confirm = page.getByRole("dialog", { name: "Clear this order?" });
      await expect(confirm.getByRole("button", { name: "Keep Order" })).toBeFocused();
      await confirm.getByRole("button", { name: "Clear Order" }).click();
      await expect(pos.getByRole("button", { name: /Checkout/ })).toBeDisabled();
    });
  }
});
