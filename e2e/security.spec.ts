import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { IS_LOCAL, origin } from "./env";
import { signInStaff } from "./auth-helpers";
import { expectInCart } from "./cart-helpers";

/**
 * Security headers and the enforced Content-Security-Policy (M3.8, ADR-077,
 * SECURITY §7.6). Every page below must load with **no** CSP violation: a script
 * without this request's nonce, a third-party origin or an inline handler would be
 * reported here before a customer meets a dead button.
 */

async function watchViolations(page: Page): Promise<() => Promise<string[]>> {
  // Collected in the test runner, so the list survives every navigation of the page.
  const seen: string[] = [];
  await page.exposeFunction("__reportCsp", (line: string) => seen.push(line));
  // Injected by the test runner, so it runs before the page's own scripts and is not subject to the CSP.
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __reportCsp: (line: string) => void }).__reportCsp(
        `${e.effectiveDirective} ${e.blockedURI || "inline"} on ${location.host}${location.pathname}`,
      );
    });
  });
  return async () => seen;
}

async function visit(page: Page, url: string, ready: () => Promise<void>) {
  const response = await page.goto(url);
  expect(response?.status(), url).toBeLessThan(400);
  await ready();
  // Late loaders (Sentry, images, fonts) report after the first paint.
  await page.waitForLoadState("networkidle");
}

test("every host sends the enforced policy with a fresh nonce", async ({ request }) => {
  const nonces = new Set<string>();
  for (const host of [null, "kitchen", "admin", "pos"] as const) {
    const path = host === "admin" || host === "pos" ? "/sign-in" : "/";
    const response = await request.get(`${origin(host)}${path}`, { maxRedirects: 0 });
    const csp = response.headers()["content-security-policy"] ?? "";
    expect(csp, `${host ?? "landing"}`).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{24}' 'strict-dynamic'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    nonces.add(/'nonce-([^']+)'/.exec(csp)?.[1] ?? "");
    const html = await response.text();
    expect(html, "the page's scripts carry the header's nonce").toContain(
      `nonce="${/'nonce-([^']+)'/.exec(csp)?.[1]}"`,
    );
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
    if (host === "admin" || host === "pos") expect(response.headers()["x-robots-tag"]).toBe("noindex");
    else expect(response.headers()["x-robots-tag"]).toBeUndefined();
  }
  expect(nonces.size, "each response has its own nonce").toBe(4);
});

test("staff hosts may post forms only to the staff applications; customer hosts only to themselves", async ({
  request,
}) => {
  const staff = (await request.get(`${origin("admin")}/sign-in`)).headers()["content-security-policy"];
  expect(staff).toContain(`form-action 'self' ${origin("admin")} ${origin("pos")}`);
  const customer = (await request.get(`${origin("kitchen")}/sign-in`)).headers()["content-security-policy"];
  // With Continue with Google on, the Supabase origin (http locally) and Google follow 'self'.
  expect(customer).toMatch(/form-action 'self'(;| https?:\/\/[^;]*;)/);
  expect(customer).not.toContain(origin("admin"));
});

test("Stripe is allowed on the Pay page only", async ({ request }) => {
  const menu = (await request.get(`${origin("kitchen")}/`)).headers()["content-security-policy"];
  expect(menu).not.toContain("stripe.com");
  const pay = (await request.get(`${origin(null)}/orders/MK-000000-0000/pay`, { maxRedirects: 0 })).headers()[
    "content-security-policy"
  ];
  expect(pay).toContain("frame-src https://js.stripe.com https://hooks.stripe.com");
  expect(pay).toContain("https://api.stripe.com");
});

test("customer pages load with no CSP violation", async ({ page }) => {
  const violations = await watchViolations(page);
  await visit(page, `${origin(null)}/`, () => expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible());
  await visit(page, `${origin("kitchen")}/`, () => expect(page.getByRole("region", { name: "Dishes" })).toBeVisible());
  // Hydrated: a tap adds to the cart (an inline script blocked by the CSP would leave it dead).
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await visit(page, `${origin(null)}/checkout`, () =>
    expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible(),
  );
  await visit(page, `${origin("kitchen")}/sign-in`, () => expect(page.getByLabel("Email")).toBeVisible());
  await visit(page, `${origin(null)}/account`, () => expect(page.locator("main")).toBeVisible());
  expect(await violations()).toEqual([]);
});

test("staff pages load with no CSP violation", async ({ page }) => {
  const violations = await watchViolations(page);
  await signInStaff(page, "admin", "kshift", "/orders");
  await expect(page).toHaveURL(/\/orders/);
  await page.waitForLoadState("networkidle");
  await visit(page, `${origin("pos")}/sign-in`, () => expect(page.locator("main")).toBeVisible());
  expect(await violations()).toEqual([]);
});

test("the report endpoint takes a browser report and stores nothing", async ({ request }) => {
  const ok = await request.post(`${origin("kitchen")}/api/csp-report`, {
    headers: { "content-type": "application/csp-report" },
    data: JSON.stringify({
      "csp-report": {
        "document-uri": `${origin("kitchen")}/orders/abc?t=secret`,
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.example/x.js",
      },
    }),
  });
  expect(ok.status()).toBe(204);
  const tooBig = await request.post(`${origin("kitchen")}/api/csp-report`, {
    headers: { "content-type": "application/csp-report" },
    data: "x".repeat(20_000),
  });
  expect(tooBig.status()).toBe(413);
});

test("the privacy notice and terms are linked from the landing footer and sign-up", async ({ page }) => {
  await page.goto(`${origin(null)}/`);
  const footer = page.locator("footer");
  await footer.getByRole("link", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL(`${origin(null)}/privacy`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Until the owner's text is in, the page says so and asks not to be indexed.
  await expect(page.getByText("This page is being written.")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.getByRole("link", { name: "Terms of service" }).click();
  await expect(page).toHaveURL(`${origin(null)}/terms`);

  await page.goto(`${origin("kitchen")}/sign-up`);
  await expect(page.getByRole("main").getByRole("link", { name: "terms" })).toHaveAttribute(
    "href",
    `${origin(null)}/terms`,
  );
  await expect(page.getByRole("main").getByRole("link", { name: "privacy notice" })).toHaveAttribute(
    "href",
    `${origin(null)}/privacy`,
  );
});

/** A value from the server's environment, as Next loads it: .env.local wins over .env. */
function serverEnv(name: string): string | null {
  if (process.env[name]) return process.env[name] ?? null;
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
    if (line) return (line[1] ?? "").trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

test("Supabase Auth refuses a password sign-in, sign-up or reset that does not come from the server (ADR-081)", async ({
  request,
}) => {
  test.skip(!IS_LOCAL, "reads the local Supabase address from .env.local");
  const url = serverEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key = serverEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  expect(url && key, "the Supabase URL and publishable key are in .env.local").toBeTruthy();
  const headers = { apikey: key ?? "", "content-type": "application/json" };
  // With CAPTCHA protection on (supabase/config.jsonc), the publishable key alone is
  // not enough: the app's throttles and Turnstile cannot be skipped by calling
  // Supabase Auth directly. The app's own sign-in tests prove the server still can.
  for (const [path, data] of [
    ["token?grant_type=password", { email: "nobody@example.test", password: "not-a-real-password" }],
    ["signup", { email: "nobody@example.test", password: "not-a-real-password" }],
    ["recover", { email: "nobody@example.test" }],
  ] as const) {
    const response = await request.post(`${url}/auth/v1/${path}`, { headers, data });
    expect(response.status(), path).toBe(400);
    expect(((await response.json()) as { error_code?: string }).error_code, path).toBe("captcha_failed");
  }
});

test("Google's map may be framed on the customer sites only", async ({ request }) => {
  const csp = async (url: string) => (await request.get(url)).headers()["content-security-policy"];
  for (const site of [origin(null), origin("kitchen"), origin("store")]) {
    expect(await csp(`${site}/`)).toMatch(/frame-src [^;]*https:\/\/www\.google\.com/);
    // The frame only: no Google script on our pages.
    expect(/script-src [^;]*/.exec((await csp(`${site}/`))!)![0]).not.toContain("google");
  }
  expect(await csp(`${origin("admin")}/sign-in`)).not.toContain("www.google.com");
  expect(await csp(`${origin("pos")}/sign-in`)).not.toContain("www.google.com");
});
