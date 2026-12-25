import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { emailCount, expectSignInPage, latestEmail, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Unified staff identity and customer accounts (M1.8; ADR-040, ADR-047;
 * SECURITY §12.9). Runs against the local stack with the demo staff of
 * supabase/seed/03_dev_staff.sql.
 */

test.beforeAll(async () => {
  await resetThrottling();
  // kmanager enrols a fresh authenticator in the MFA test.
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
});

test.describe("landing after sign-in (§12.3)", () => {
  test("a cashier signing in on admin. lands on the register on pos. without signing in again", async ({ page }) => {
    await signInStaff(page, "admin", "kcashier");
    await expect(page).toHaveURL(`${origin("pos")}/?division=kitchen`);
    // Signed in, on a browser that is not a registered till (ADR-031): the till screen, not the sign-in page.
    await expect(page.getByRole("heading", { name: "This device is not a till" })).toBeVisible();
  });

  test("an employee with Admin and the POS lands in Admin, never on a selector (ADR-050)", async ({ page }) => {
    await signInStaff(page, "pos", "kshift");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    await expect(page.getByRole("button", { name: "Switch app" })).toBeVisible();

    // The fallback chooser lists applications, not workspaces.
    await page.goto(`${origin("admin")}/workspaces`);
    const list = page.getByRole("list", { name: "Your apps" });
    await expect(list.getByRole("button")).toHaveCount(2);
    await expect(list.getByRole("button", { name: /Makola Admin/ })).toBeVisible();
    await expect(list.getByRole("button", { name: /Makola POS/ })).toBeVisible();
  });

  test("one application: no app switcher; the sidebar shows only the modules allowed", async ({ page }) => {
    await signInStaff(page, "admin", "kstaff");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Switch app" })).toHaveCount(0);
    const rail = page.getByRole("navigation", { name: "Admin" });
    // Grouped by job (ADR-060): Products under Catalogue is the current page; Orders,
    // also under /kitchen, is not marked.
    await expect(rail.getByRole("link", { name: "Products" })).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("button", { name: "Catalogue" })).toHaveAttribute("aria-expanded", "true");
    await expect(rail.getByRole("link", { name: "Orders", exact: true })).not.toHaveAttribute("aria-current", "page");
    for (const hidden of ["Devices", "Settings"]) {
      await expect(rail.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
    }
    // Every Admin user has a Dashboard, scoped to what they may see.
    await rail.getByRole("link", { name: /^Dashboard/ }).click();
    await expect(page).toHaveURL(`${origin("admin")}/`);
    // The Dashboard (ADR-125): the Kitchen's orders, and no money without reports.view.
    await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), Kwame$/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Orders today/ })).toBeVisible();
    await expect(page.getByText("Sales today")).toHaveCount(0);
    // Modules not built yet show only to those who see the settings (ADR-082).
    await expect(rail.getByText("Inventory")).toHaveCount(0);
    await expect(rail.getByText("Administration")).toHaveCount(0);
  });

  test("an employee without roles sees the none-assigned screen", async ({ page }) => {
    await signInStaff(page, "admin", "nobody");
    await expect(page).toHaveURL(`${origin("admin")}/workspaces`);
    await expect(page.getByRole("heading", { name: "No app has been assigned to you" })).toBeVisible();
  });

  test("a safe next path is honoured; an external one is not", async ({ page }) => {
    await signInStaff(page, "admin", "kstaff", "/kitchen");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);

    const fresh = await page.context().browser()!.newPage();
    await signInStaff(fresh, "admin", "kstaff", "//evil.example/steal");
    await expect(fresh).toHaveURL(new RegExp(`^${origin("admin").replace(/\./g, "\\.")}/`));
    await fresh.close();
  });

  test("wrong credentials and a suspended account get one uniform message", async ({ page }) => {
    for (const username of ["no-such-user", "suspended"]) {
      await signInStaff(page, "admin", username);
      await expect(page.getByText("The username or password is incorrect.")).toBeVisible();
    }
  });
});

test.describe("authorization is enforced by each destination", () => {
  test("a Kitchen-only employee gets 403 for Store, platform and the POS", async ({ page }) => {
    await signInStaff(page, "pos", "kstaff");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`); // handed off: their only workspace
    for (const path of ["/store", "/platform", "/devices"]) {
      const response = await page.goto(`${origin("admin")}${path}`);
      expect(response?.status(), path).toBe(403);
      await expect(page.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
    }
    // The family started on pos., so pos. has a session, but no pos.access.
    const pos = await page.goto(`${origin("pos")}/`);
    expect(pos?.status()).toBe(403);
    // The page says who is signed in here, and lets them change.
    await expect(page.getByText(/^Signed in as .+ \(kstaff\)$/)).toBeVisible();
    await page.getByRole("button", { name: "Sign in as someone else" }).click();
    await expectSignInPage(page, "pos");
  });

  test("a cashier gets 403 on admin. modules", async ({ page }) => {
    await signInStaff(page, "admin", "kcashier");
    await expect(page).toHaveURL(`${origin("pos")}/?division=kitchen`);
    const response = await page.goto(`${origin("admin")}/kitchen`);
    expect(response?.status()).toBe(403);
    const store = await page.goto(`${origin("pos")}/?division=store`);
    expect(store?.status()).toBe(403);
  });
});

test.describe("session family (§12.4)", () => {
  test("switching hosts asks for nothing; one sign-out signs out both", async ({ page }) => {
    // Signed in on pos., landed in Admin through the handoff: no second sign-in.
    await signInStaff(page, "pos", "kshift");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();

    // Back to the register through the app switcher.
    const posItem = page.getByRole("menuitem", { name: "Makola POS" });
    await expect(async () => {
      // Retried: a click before hydration does not open the menu.
      if (!(await posItem.isVisible())) await page.getByRole("button", { name: "Switch app" }).click();
      await expect(posItem).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await expect(page.getByRole("menuitem", { name: "Makola Admin" })).toBeDisabled();
    await posItem.click();
    await expect(page).toHaveURL(`${origin("pos")}/?division=kitchen`);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expectSignInPage(page, "pos");
    await page.goto(`${origin("admin")}/kitchen`);
    await expectSignInPage(page, "admin");
  });

  test("handoff secrets: staff origins only, single use", async ({ page, request }) => {
    let captured: string | null = null;
    await page.route(`${origin("admin")}/auth/handoff`, async (route) => {
      captured = route.request().postData();
      await route.continue();
    });
    await signInStaff(page, "pos", "kstaff");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    expect(captured).toMatch(/^secret=[0-9a-f]{64}$/);
    expect(page.url()).not.toContain("secret");

    const post = (originHeader: string) =>
      request.post(`${origin("admin")}/auth/handoff`, {
        headers: { origin: originHeader, "content-type": "application/x-www-form-urlencoded" },
        data: captured!,
        maxRedirects: 0,
      });

    // A replay from a staff origin: refused (single use).
    const replay = await post(origin("pos"));
    expect(replay.status()).toBe(303);
    expect(replay.headers()["location"]).toContain("/sign-in?handoff=failed");
    // From a customer host or a foreign site: refused before the secret is read.
    expect((await post(origin("kitchen"))).status()).toBe(403);
    expect((await post("https://evil.example")).status()).toBe(403);
  });

  test("the realtime token route serves only same-origin requests", async ({ page, request }) => {
    await signInStaff(page, "admin", "kstaff");
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    const result = await page.evaluate(async () => {
      const res = await fetch("/api/session/realtime-token", { headers: { "x-makola-client": "web" } });
      const body = (await res.json()) as { access_token?: string; refresh_token?: string };
      return { status: res.status, hasAccess: Boolean(body.access_token), hasRefresh: "refresh_token" in body };
    });
    expect(result).toEqual({ status: 200, hasAccess: true, hasRefresh: false });
    // Without the header (a navigation, a cross-origin page): refused.
    expect((await request.get(`${origin("admin")}/api/session/realtime-token`)).status()).toBe(403);
    const crossSite = await request.get(`${origin("admin")}/api/session/realtime-token`, {
      headers: { "x-makola-client": "web", "sec-fetch-site": "same-site" },
    });
    expect(crossSite.status()).toBe(403);
  });
});

test.describe("MFA (SECURITY §8)", () => {
  async function enrol(page: Page) {
    await expect(page).toHaveURL(/\/mfa/);
    await page.getByRole("button", { name: "Set up authenticator app" }).click();
    const secret = (await page
      .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
      .first()
      .textContent())!.trim();
    await page.getByLabel("Authenticator code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
    return secret;
  }

  test("a manager must enrol TOTP; the verification covers the other host", async ({ page }) => {
    test.slow(); // waits up to 30 s for a fresh TOTP time step
    await signInStaff(page, "admin", "kmanager");
    const secret = await enrol(page);
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();

    // A new sign-in asks for the code, not a new enrolment.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expectSignInPage(page, "admin");
    await signInStaff(page, "admin", "kmanager");
    await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
    await page.getByLabel("Authenticator code").fill("000000");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByText("That code is not valid.")).toBeVisible();
    // Wait for a fresh time step so the code differs from the enrolment one.
    await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
    await page.getByLabel("Authenticator code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
  });
});

test.describe("customer email links (SECURITY §7.4)", () => {
  test("a reset email links back to the site that sent it; staff addresses get none", async ({ page }) => {
    const email = `reset-${Date.now()}@example.test`;
    await page.goto(`${origin("store")}/sign-up`);
    await page.getByLabel("First name").fill("Kojo");
    await page.getByLabel("Last name").fill("Reset");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(`${origin("store")}/account`);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(`${origin("store")}/`);

    await page.goto(`${origin("store")}/forgot-password`);
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("If an account uses that address")).toBeVisible();

    const message = await latestEmail(email);
    expect(message).not.toBeNull();
    const link = /href="([^"]+)"/.exec(message!.html)![1]!.replace(/&amp;/g, "&");
    expect(link.startsWith(`${origin("store")}/auth/confirm?token_hash=`)).toBe(true);

    await page.goto(link);
    await page.getByRole("button", { name: "Continue to choose a new password" }).click();
    await expect(page).toHaveURL(`${origin("store")}/account/password`);
    await page.getByRole("textbox", { name: "New password" }).fill("customer-pass-2");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByText("Your password has been changed.")).toBeVisible();

    // The link works once.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(`${origin("store")}/`);
    await page.goto(link);
    await page.getByRole("button", { name: "Continue to choose a new password" }).click();
    await expect(page.getByText("That link has expired or was already used.")).toBeVisible();

    // Staff never receive auth email.
    const before = await emailCount("staff-login");
    await page.goto(`${origin("kitchen")}/forgot-password`);
    await page.getByLabel("Email").fill("00000000-0000-4000-8000-000000035b01@staff-login.localtest.me");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("If an account uses that address")).toBeVisible();
    expect(await emailCount("staff-login")).toBe(before);
  });
});

test.describe("customer sign-out", () => {
  test("a session large enough to be split across cookies is fully cleared", async ({ page, context }) => {
    // Long names make the session cookie chunked (mk-cust.0, mk-cust.1).
    await page.goto(`${origin("store")}/sign-up`);
    await page.getByLabel("First name").fill("A".repeat(40));
    await page.getByLabel("Last name").fill("B".repeat(40));
    await page.getByLabel("Email").fill(`chunks-${Date.now()}@example.test`);
    await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(`${origin("store")}/account`);
    const session = async () => (await context.cookies()).filter((c) => /^mk-cust(\.\d+)?$/.test(c.name));
    expect((await session()).map((c) => c.name)).toContain("mk-cust.1");

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(`${origin("store")}/`);
    expect(await session()).toEqual([]);
  });
});

/** The server's MAKOLA_GOOGLE_SIGN_IN, from the environment or the repository's .env files. */
function googleOn(): boolean {
  if (process.env.MAKOLA_GOOGLE_SIGN_IN) return process.env.MAKOLA_GOOGLE_SIGN_IN === "true";
  // As Next loads them: .env.local wins over .env.
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, "utf8").match(/^MAKOLA_GOOGLE_SIGN_IN=(.*)$/m);
    if (line) return (line[1] ?? "").trim().replace(/^["']|["']$/g, "") === "true";
  }
  return false;
}

test.describe("Continue with Google (ADR-055)", () => {
  test("hidden until the server switches it on; a failed return says so and signs nobody in", async ({
    page,
    context,
  }) => {
    await page.goto(`${origin("kitchen")}/sign-in`);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    // Shown exactly when the server has MAKOLA_GOOGLE_SIGN_IN=true (read here from the same env files).
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(googleOn() ? 1 : 0);

    // A forged or replayed return (no code-verifier cookie) gets no session.
    await page.goto(`${origin("store")}/auth/callback?code=forged`);
    await expect(page).toHaveURL(`${origin("store")}/sign-in?google=failed`);
    await expect(page.getByText("Google sign-in did not finish")).toBeVisible();
    const cookies = await context.cookies(origin("store"));
    expect(cookies.filter((c) => c.name.startsWith("mk-cust") && !c.name.includes("code-verifier"))).toHaveLength(0);
  });
});

test.describe("customer sign-in throttle (R-38, ADR-077)", () => {
  test("five wrong passwords for one email pause sign-in for that email", async ({ page }) => {
    const email = `throttle-${Date.now()}@example.test`;
    await page.goto(`${origin("kitchen")}/sign-in`);
    await page.getByLabel("Email").fill(email);
    const attempt = async (i: number) => {
      await page.getByRole("textbox", { name: "Password" }).fill(`wrong-pass-${i}`);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      // The form clears the password when the answer comes, and keeps the email.
      await expect(page.getByRole("textbox", { name: "Password" })).toHaveValue("");
      await expect(page.getByLabel("Email")).toHaveValue(email);
    };
    for (let i = 0; i < 5; i++) {
      await attempt(i);
      await expect(page.getByText("The email or password is incorrect.")).toBeVisible();
    }
    await attempt(5);
    await expect(page.getByText("Too many attempts. Try again in 15 minutes.")).toBeVisible();
    // Every try is kept, as hashes only: never the address.
    const rows = await sql(
      "select count(*)::int as n, bool_and(email_hash ~ '^[0-9a-f]{64}$') as hashed from private.customer_auth_attempts where email_hash = encode(extensions.digest($1, 'sha256'), 'hex')",
      [email],
    );
    expect(rows.rows[0]).toEqual({ n: 6, hashed: true });
    await resetThrottling();
  });
});
