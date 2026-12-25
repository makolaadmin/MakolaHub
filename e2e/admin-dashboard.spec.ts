import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff } from "./auth-helpers";
import { origin } from "./env";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";

/**
 * The Admin Dashboard (ADR-125). An admin of the spec's own (`e2e-dashboard`, made once and
 * kept) enrols two-step sign-in, so no seeded account's authenticator is touched. The spec
 * only reads: it places no order and changes no setting. Each figure must agree with the page
 * it opens (Sales today, This week and This month with Reports' net sales), and
 * Kitchen staff see their own division's orders and no money.
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-dashboard",
  authId: "00000000-0000-4000-8000-0000000dda01",
  staffId: "00000000-0000-4000-8000-0000000ddb01",
  displayName: "Dashboard Tester",
};
const admin = (p: string) => `${origin("admin")}${p}`;
const MONEY = /\$[\d,]+\.\d{2}/;

let page: Page;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  page = await browser.newPage();
  await signInSpecAdmin(page, ADMIN, "/");
});

test.afterAll(async () => {
  await page.close();
});

test("the admin's Dashboard: a greeting, the shops, today's figures, and the rest", async () => {
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), Dashboard$/ })).toBeVisible();
  // No product search in the top bar (owner, 2026-12-24).
  await expect(page.getByRole("banner").getByRole("searchbox")).toHaveCount(0);
  const rail = page.getByRole("navigation", { name: "Admin" });
  // Built: no "Soon" beside it any more, and it is the current page.
  await expect(rail.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  const shops = page.getByRole("list", { name: "The shops now" });
  await expect(shops.getByText("Kitchen", { exact: true })).toBeVisible();
  await expect(shops.getByText("Store", { exact: true })).toBeVisible();
  const today = page.getByRole("navigation", { name: "Today" });
  for (const card of ["Sales today", "Orders today", "This week", "This month"]) {
    await expect(today.getByRole("link", { name: new RegExp(`^${card}`) })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Last 14 days" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Best sellers" })).toBeVisible();
  // Nothing wider than the window, on a computer or a phone.
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
});

test("the bell lists what Needs attention lists, in a drop-down, and a line opens its page (ADR-131)", async () => {
  await page.goto(admin("/"));
  const card = page.getByRole("region", { name: "Needs attention" });
  await expect(card).toBeVisible();
  const expected = await card.getByRole("link").evaluateAll((links) => links.map((l) => l.getAttribute("href")));
  const bell = page.getByRole("banner").getByRole("button", { name: /^Notifications(: \d+)?$/ });
  const notices = page.getByRole("region", { name: "Notifications" });
  await bell.click();
  await expect(notices).toBeVisible();
  await expect(notices.getByText("Coming soon")).toHaveCount(0);
  if (expected.length === 0) {
    await expect(notices.getByText("All clear")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notices).toBeHidden();
    return;
  }
  const lines = notices.getByRole("link");
  await expect(lines).toHaveCount(expected.length);
  expect(await lines.evaluateAll((links) => links.map((l) => l.getAttribute("href")))).toEqual(expected);
  // A small drop-down, not a page or a side panel.
  const box = (await notices.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(360);
  expect(box.height).toBeLessThan(page.viewportSize()!.height);
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/bell.png` });
  await lines.first().click();
  await expect(page).toHaveURL(admin(expected[0]!));
  await expect(notices).toBeHidden();
});

/** A money card shows what Reports shows as net sales for the same days, and opens it there. */
for (const [label, address] of [
  ["Sales today", /\/reports\?range=today$/],
  ["This week", /\/reports\?range=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/],
  ["This month", /\/reports\?range=month$/],
] as const) {
  test(`${label} is Reports' net sales for the same days, and opens it`, async () => {
    await page.goto(admin("/"));
    const card = page.getByRole("navigation", { name: "Today" }).getByRole("link", { name: new RegExp(`^${label}`) });
    const shown = (await card.textContent())!.match(MONEY)![0];
    await card.click();
    await expect(page).toHaveURL(address);
    const figures = page.getByRole("region", { name: "Key figures" });
    await expect(figures.locator("div", { hasText: /^Net sales/ }).first()).toContainText(shown);
  });
}

test("Kitchen staff see their division's orders and no money", async ({ browser }) => {
  const staff = await browser.newPage();
  // Kitchen staff land on Products; the Dashboard is one click away.
  await signInStaff(staff, "admin", "kstaff");
  await expect(staff).toHaveURL(/\/products/);
  await staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(staff).toHaveURL(admin("/"));
  await expect(staff.getByRole("heading", { name: /^Good (morning|afternoon|evening), Kwame$/ })).toBeVisible();
  const shops = staff.getByRole("list", { name: "The shops now" });
  await expect(shops.getByText("Kitchen", { exact: true })).toBeVisible();
  await expect(shops.getByText("Store", { exact: true })).toHaveCount(0);
  const today = staff.getByRole("navigation", { name: "Today" });
  await expect(today.getByRole("link", { name: /^Orders today/ })).toBeVisible();
  // No reports.view: no sales, no chart, no best sellers.
  await expect(staff.getByText("Sales today")).toHaveCount(0);
  await expect(staff.getByRole("heading", { name: "Last 14 days" })).toHaveCount(0);
  await expect(staff.getByRole("heading", { name: "Best sellers" })).toHaveCount(0);
  // An attention row, when there is one, opens its page.
  const rows = staff.getByRole("region", { name: "Needs attention" }).getByRole("link");
  if ((await rows.count()) > 0) {
    const href = await rows.first().getAttribute("href");
    await rows.first().click();
    await expect(staff).toHaveURL(admin(href!));
  }
  await staff.close();
});
