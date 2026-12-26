import { expect, test } from "@playwright/test";
import { DEV_PASSWORD, resetThrottling, signInStaff } from "./auth-helpers";
import { origin } from "./env";

/**
 * Session cookies across subdomains (ADR-040, SECURITY §7.2), run in Chrome,
 * Edge and Firefox by `pnpm test:auth-cookies`. Chrome refused the parent-domain
 * cookie on *.localhost (M1.8), so development runs on localtest.me (DOMAIN §3.8,
 * R-30); these tests keep checking it.
 */

test.beforeAll(resetThrottling);

test("one customer sign-in covers kitchen. and store.; staff hosts ignore it", async ({ page, context }) => {
  const email = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

  await page.goto(`${origin("kitchen")}/sign-up`);
  await page.getByLabel("First name").fill("Abena");
  await page.getByLabel("Last name").fill("Test");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await expect(page.getByRole("main").getByText(email)).toBeVisible();

  // HttpOnly, on the parent domain; never readable by page scripts.
  const cookies = await context.cookies(origin("kitchen"));
  const session = cookies.filter((c) => c.name.startsWith("mk-cust"));
  expect(session.length).toBeGreaterThan(0);
  for (const c of session) {
    expect(c.httpOnly).toBe(true);
    expect(c.domain.replace(/^\./, "")).toBe(new URL(origin(null)).hostname);
  }
  expect(await page.evaluate(() => document.cookie)).not.toContain("mk-cust");

  // Store: already signed in. (Its header shows the address too, so look in the page itself.)
  await page.goto(`${origin("store")}/account`);
  await expect(page).toHaveURL(`${origin("store")}/account`);
  await expect(page.getByRole("main").getByText(email)).toBeVisible();
  // Asked with the page's own cookies, not by opening the JSON as a page: Firefox under
  // Playwright cannot hand back the body of a JSON document it navigated to.
  const me = await page.request.get(`${origin("store")}/api/me`);
  expect(await me.json()).toMatchObject({ signedIn: true, email });
  expect(await page.evaluate(() => document.cookie)).not.toContain("mk-cust");

  // Staff hosts never accept it.
  await page.goto(`${origin("admin")}/workspaces`);
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fworkspaces$/);
  await page.goto(`${origin("pos")}/`);
  await expect(page).toHaveURL(/\/sign-in/);

  // Signing out on the Store signs out the Kitchen too.
  await page.goto(`${origin("store")}/account`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${origin("store")}/`);
  const after = await page.request.get(`${origin("kitchen")}/api/me`);
  expect(await after.json()).toEqual({ signedIn: false });
});

test("staff cookies are host-only and HttpOnly; none reaches a customer host", async ({ page, context }) => {
  await signInStaff(page, "admin", "kshift");
  await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);

  const all = await context.cookies();
  const staff = all.filter((c) => c.name.startsWith("mk-staff"));
  expect(staff.length).toBeGreaterThan(0);
  for (const c of staff) {
    expect(c.httpOnly).toBe(true);
    expect(c.domain).toBe(new URL(origin("admin")).hostname); // host-only: no leading dot, no parent domain
  }
  for (const customerHost of ["kitchen", "store"] as const) {
    const sent = await context.cookies(origin(customerHost));
    expect(sent.filter((c) => c.name.startsWith("mk-staff"))).toEqual([]);
  }
  expect(await page.evaluate(() => document.cookie)).not.toContain("mk-staff");
});

test("a staff account cannot sign in on a customer site", async ({ page }) => {
  const { sql } = await import("./auth-helpers");
  const { rows } = await sql(
    "select u.email from public.staff_members sm join auth.users u on u.id = sm.auth_user_id where sm.username = 'kstaff'",
  );
  await page.goto(`${origin("kitchen")}/sign-in`);
  await page.getByLabel("Email").fill(rows[0].email as string);
  await page.getByRole("textbox", { name: "Password" }).fill(DEV_PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
  const me = await page.request.get(`${origin("kitchen")}/api/me`);
  expect(await me.json()).toEqual({ signedIn: false });
});

test("the Makola account on the main site: sign up there, greeted in the header, signed in everywhere (ADR-051)", async ({
  page,
}) => {
  const email = `main-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

  await page.goto(`${origin(null)}/sign-up`);
  await expect(page.getByRole("link", { name: /Back to the market/ })).toHaveAttribute("href", "/");
  await page.getByLabel("First name").fill("Efua");
  await page.getByLabel("Last name").fill("Mensah");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(`${origin(null)}/account`);
  await expect(page.getByRole("main").getByText(email)).toBeVisible();
  await expect(page.getByText("Your account works on Makola Kitchen and Makola Store.")).toBeVisible();

  // The same session on the Kitchen, with no second sign-in.
  const kitchen = await page.request.get(`${origin("kitchen")}/api/me`);
  expect(await kitchen.json()).toMatchObject({ signedIn: true, email });

  // The cached landing page greets the customer once it has loaded.
  await page.goto(`${origin(null)}/`);
  const account = page.locator("header").getByRole("button", { name: "Hi, Efua, Account" });
  await expect(account).toBeVisible();
  await account.click();
  await page.locator("header").getByRole("button", { name: "Sign out" }).click();
  // Already on "/": wait for the signed-out header, not the URL.
  await expect(page.locator("header").getByRole("button", { name: "Sign in, Account", exact: true })).toBeVisible();
  const after = await page.request.get(`${origin("kitchen")}/api/me`);
  expect(await after.json()).toEqual({ signedIn: false });
});

test("signing in on the main site returns to the market", async ({ page }) => {
  const email = `back-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  await page.goto(`${origin("kitchen")}/sign-up`);
  await page.getByLabel("First name").fill("Kojo");
  await page.getByLabel("Last name").fill("Test");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/`);

  // On the main site, Sign in is a modal over the page (owner request, 2026-12-21).
  await page.goto(`${origin(null)}/`);
  await page.locator("header").getByRole("button", { name: "Account" }).click();
  await page.locator("header").getByRole("link", { name: "Sign in" }).click();
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${origin(null)}/`);
  await expect(page.locator("header").getByRole("button", { name: "Hi, Kojo, Account" })).toBeVisible();
});
