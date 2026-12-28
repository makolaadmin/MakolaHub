import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff } from "./auth-helpers";
import { origin } from "./env";
import { expectInCart } from "./cart-helpers";

/**
 * Accessibility audit of the real screens (M3.8, ADR-077): axe (WCAG 2.2 A/AA) on
 * each page a customer or a staff member meets first. The component gallery has
 * its own audit (ui-gallery.spec.ts); this one catches what pages add around the
 * primitives: landmarks, headings, labels, contrast of page-level text.
 */

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function audit(page: Page, url: string, ready: (page: Page) => Promise<void>) {
  await page.goto(url);
  await ready(page);
  // Opening animations (dialogs, toasts) settle before contrast is measured.
  await page.waitForTimeout(600);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect.soft(summary, url).toEqual([]);
}

const h1 = (page: Page) => expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

test("customer pages pass axe", async ({ page }) => {
  test.setTimeout(120_000);
  // Measured in their final state: with reduced motion nothing waits to fade in on scroll.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await audit(page, `${origin(null)}/`, h1);
  await audit(page, `${origin(null)}/privacy`, h1);
  await audit(page, `${origin(null)}/terms`, h1);
  await audit(page, `${origin(null)}/faq`, h1);
  await audit(page, `${origin("kitchen")}/`, (p) => expect(p.getByRole("region", { name: "Dishes" })).toBeVisible());
  await audit(page, `${origin("kitchen")}/menu/jollof-rice`, (p) =>
    expect(p.getByRole("dialog", { name: "Jollof Rice" })).toBeVisible(),
  );
  await page.goto(`${origin("kitchen")}/`);
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  // Dishes and groceries together: the checkout with both parts.
  await page.goto(`${origin("store")}/products/chin-chin`);
  await expect(page.getByRole("banner").getByTestId("cart-button")).toHaveAccessibleName(/, 1 item$/);
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByText("1 in your cart")).toBeVisible({ timeout: 15_000 });
  await audit(page, `${origin(null)}/checkout`, (p) =>
    expect(p.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible(),
  );
  await audit(page, `${origin("kitchen")}/sign-in`, (p) => expect(p.getByLabel("Email")).toBeVisible());
  await audit(page, `${origin("kitchen")}/sign-up`, (p) => expect(p.getByLabel("First name")).toBeVisible());
  await audit(page, `${origin("kitchen")}/forgot-password`, (p) => expect(p.getByLabel("Email")).toBeVisible());
  await audit(page, `${origin("store")}/`, h1);
  await audit(page, `${origin("store")}/category/snacks`, (p) =>
    expect(p.getByRole("list", { name: "Products" })).toBeVisible(),
  );
  await audit(page, `${origin("store")}/search?q=rice`, h1);
  await audit(page, `${origin("store")}/brands`, h1);
  await audit(page, `${origin("store")}/categories`, h1);
  await audit(page, `${origin("store")}/products/chin-chin`, (p) =>
    expect(p.getByRole("heading", { name: "Peace Chin Chin", level: 1 })).toBeVisible(),
  );
  await audit(page, `${origin("store")}/sign-in`, (p) => expect(p.getByLabel("Email")).toBeVisible());
});

test("the landing page's open search and cart panels pass axe", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await audit(page, `${origin(null)}/`, async (p) => {
    await expect(async () => {
      await p.getByRole("searchbox", { name: "Search products" }).fill("");
      await p.getByRole("searchbox", { name: "Search products" }).fill("rice");
      await expect(p.getByRole("list", { name: "Search results" })).toBeVisible({ timeout: 1_000 });
    }).toPass();
  });
  await page.goto(`${origin("kitchen")}/`);
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await audit(page, `${origin(null)}/`, async (p) => {
    await expect(p.getByTestId("cart-button")).toHaveAccessibleName(/1 item$/);
    await p.getByTestId("cart-button").click();
    await expect(p.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" })).toBeVisible();
  });
});

test("the main site's account modal passes axe in each of its forms", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const name of ["Sign in", "Create account"]) {
    await audit(page, `${origin(null)}/`, async (p) => {
      const link = p.getByRole("banner").getByRole("link", { name, exact: true });
      await expect(async () => {
        await p.getByRole("banner").getByRole("button", { name: "Account" }).click();
        await expect(link).toBeVisible({ timeout: 1_000 });
      }).toPass();
      await link.click();
      await expect(p.getByRole("dialog").getByLabel("Email")).toBeVisible();
    });
  }
});

test("staff pages pass axe", async ({ page }) => {
  test.setTimeout(120_000);
  await resetThrottling();
  await audit(page, `${origin("admin")}/sign-in`, (p) => expect(p.getByLabel("Username")).toBeVisible());
  await audit(page, `${origin("pos")}/sign-in`, (p) => expect(p.getByLabel("Username")).toBeVisible());
  await signInStaff(page, "admin", "kstaff", "/orders");
  await expect(page).toHaveURL(/\/orders/);
  for (const path of ["/orders", "/kitchen/ordering", "/kitchen/hours", "/customers"]) {
    await audit(page, `${origin("admin")}${path}`, h1);
  }
});
