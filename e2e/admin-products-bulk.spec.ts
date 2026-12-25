import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";

/**
 * The Products bulk bar after a row was changed by hand (owner report, 2026-12-24). A status
 * changed in the row's own select is shown at once; once the list is refreshed the server's
 * value must show again, so a later bulk action that brings the row back to an earlier value
 * shows it. The spec uses Beef Stew, a Kitchen dish no other spec reads, moves it only between
 * Hidden and Drafts (neither is on sale), and puts its status back afterwards.
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-products",
  authId: "00000000-0000-4000-8000-0000000dda02",
  staffId: "00000000-0000-4000-8000-0000000ddb02",
  displayName: "Products Tester",
};
const BEEF_STEW = "00000000-0000-4000-8000-0000000d0007";

let page: Page;
let before = "hidden";

const saved = async () =>
  (await sql("select status::text from public.division_offerings where id = $1", [BEEF_STEW])).rows[0].status as string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  before = await saved();
  // Hidden to start, so nothing in this spec ever puts the dish on sale.
  await sql("update public.division_offerings set status = 'hidden', archived_at = null where id = $1", [BEEF_STEW]);
  page = await browser.newPage();
  await signInSpecAdmin(page, ADMIN, "/products?show=kitchen");
});

test.afterAll(async () => {
  await sql(
    `update public.division_offerings
     set status = $2::public.offering_status, archived_at = case when $2 = 'archived' then now() end
     where id = $1`,
    [BEEF_STEW, before],
  );
  await page.close();
});

test("a bulk action shows its result on a row that was changed by hand", async () => {
  await page.getByRole("searchbox", { name: "Search products" }).fill("Beef Stew");
  const select = page.getByRole("combobox", { name: "Status of Beef Stew", exact: true });
  await expect(select).toHaveValue("hidden");

  // By hand: Drafts, then back to Hidden. Each change is saved and the list refreshed
  // (the router's RSC refetch) before the next, as when a person takes a few seconds.
  const byHand = async (value: string) => {
    const refreshed = page.waitForResponse(
      (r) => r.request().method() === "GET" && r.request().headers()["rsc"] === "1" && r.url().includes("/products"),
    );
    await select.selectOption(value);
    await refreshed;
    // React applies the refreshed list a moment after it arrives; nothing on the row shows it.
    await page.waitForTimeout(1500);
    await expect.poll(saved).toBe(value);
    await expect(select).toHaveValue(value);
    await expect(select).toBeEnabled();
  };
  await byHand("draft");
  await byHand("hidden");

  // Now the bulk bar: Move to drafts, which is the value the row had a moment ago.
  const bar = page.getByRole("region", { name: "Selected products" });
  await page.getByRole("checkbox", { name: "Select Beef Stew", exact: true }).check();
  await expect(bar.getByText("1 selected")).toBeVisible();
  await bar.getByRole("button", { name: "Move to drafts", exact: true }).click();
  await expect.poll(saved).toBe("draft");
  await expect(select).toHaveValue("draft");
  await expect(page.getByRole("checkbox", { name: "Select Beef Stew", exact: true })).not.toBeChecked();

  // And back with Hide.
  await page.getByRole("checkbox", { name: "Select Beef Stew", exact: true }).check();
  await bar.getByRole("button", { name: "Hide", exact: true }).click();
  await expect.poll(saved).toBe("hidden");
  await expect(select).toHaveValue("hidden");
});
