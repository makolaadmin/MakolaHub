import { expect, test } from "@playwright/test";
import { resetThrottling, signInStaff } from "./auth-helpers";
import { origin } from "./env";

/** The Ask button right of Sign out in Admin's sidebar (owner requests, 2026-12-24; UI_UX §4). */

test.beforeEach(async () => {
  await resetThrottling();
});

test("Ask sits right of Sign out and opens one row, centred, that searches the page; only Hide or Escape close it", async ({
  page,
}) => {
  await signInStaff(page, "admin", "kstaff", "/orders");
  await expect(page).toHaveURL(`${origin("admin")}/orders`);
  const ask = page.getByRole("button", { name: "Ask", exact: true });
  const signOut = page.getByRole("button", { name: "Sign out" });
  const a = (await ask.boundingBox())!;
  const s = (await signOut.boundingBox())!;
  expect([a.width, a.height]).toEqual([32, 32]);
  // Sign out is as wide as its words, with clean space before Ask.
  expect(a.x - (s.x + s.width)).toBeGreaterThan(40);
  expect(Math.abs(a.y + a.height / 2 - (s.y + s.height / 2))).toBeLessThan(2);

  // The page's scripts move the focus into the box: wait for them before the first click.
  await page.waitForLoadState("networkidle");
  await ask.click();
  const box = page.getByRole("form", { name: "Ask" });
  const input = box.getByRole("textbox", { name: "Ask anything" });
  await expect(input).toBeFocused();
  await expect(ask).toHaveAttribute("aria-expanded", "true");
  // One row, centred across the window (measured once its 0.15s rise has ended).
  await page.waitForTimeout(300);
  const b = (await box.boundingBox())!;
  expect(b.height).toBe(48);
  expect(Math.abs(b.x + b.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(2);
  for (const name of ["Point at something", "Hide", "Send"]) {
    const tool = (await box.getByRole("button", { name }).boundingBox())!;
    expect(Math.abs(tool.y + tool.height / 2 - (b.y + b.height / 2))).toBeLessThan(2);
  }
  const send = box.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();

  // For now Enter is the page's own search.
  await input.fill("Sobolo");
  await input.press("Enter");
  await expect(page.getByRole("main").locator('input[type="search"]')).toHaveValue("Sobolo");
  // A click elsewhere leaves it open.
  await page.mouse.click(1100, 300);
  await expect(input).toBeVisible();

  // Point at something: the box steps aside, a click picks a part of the page without acting on it.
  await box.getByRole("button", { name: "Point at something" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Click something on the page" })).toBeVisible();
  await expect(input).toBeHidden();
  const heading = (await page.getByRole("main").getByRole("heading", { level: 1 }).boundingBox())!;
  await page.mouse.click(heading.x + 10, heading.y + heading.height / 2);
  await expect(page).toHaveURL(`${origin("admin")}/orders`);
  await expect(box.getByRole("button", { name: /^Stop pointing at / })).toBeVisible();

  await box.getByRole("button", { name: "Hide" }).click();
  await expect(input).toBeHidden();
  await expect(ask).toHaveAttribute("aria-expanded", "false");
  await ask.click();
  await expect(input).toHaveValue("Sobolo");
  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();
});
