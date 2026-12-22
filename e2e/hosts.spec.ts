import { expect, test, type Page } from "@playwright/test";
import { IS_LOCAL, origin, ROOT } from "./env";

/** Whether the deployment serves this app or its holding page (M1.9 launch gate). */
async function isLive(page: Page, subdomain: string | null): Promise<boolean> {
  const response = await page.request.get(`${origin(subdomain)}/api/health`);
  return ((await response.json()) as { live: boolean }).live;
}

/**
 * Hostname routing (DOMAIN §2, ADR-040, ADR-042). Uses the browser, which resolves
 * the local development hosts on every platform.
 */

const apps = [
  { app: "landing", subdomain: null },
  { app: "kitchen", subdomain: "kitchen" },
  { app: "store", subdomain: "store" },
  { app: "admin", subdomain: "admin" },
  { app: "pos", subdomain: "pos" },
] as const;

for (const { app, subdomain } of apps) {
  test(`${app} host serves its own app`, async ({ page }) => {
    const response = await page.goto(`${origin(subdomain)}/api/health`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    const body = (await response?.json()) as { status: string; app: string };
    expect(body).toMatchObject({ status: "ok", app });

    const home = await page.goto(`${origin(subdomain)}/`);
    expect(home?.status()).toBe(200);
  });
}

test("staff hosts are not indexed", async ({ page }) => {
  for (const subdomain of ["admin", "pos"]) {
    await page.goto(`${origin(subdomain)}/`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
});

test("another app's route tree is never reachable by path", async ({ page }) => {
  for (const path of ["/kitchen", "/landing", "/admin", "/pos", "/store"]) {
    const response = await page.goto(`${origin(null)}${path}`);
    expect(response?.status(), `landing ${path}`).toBe(404);
  }
  for (const path of ["/landing", "/pos"]) {
    const response = await page.goto(`${origin("kitchen")}${path}`);
    expect(response?.status(), `kitchen ${path}`).toBe(404);
  }
});

test("staging stays out of search engines on every host", async ({ page }) => {
  const health = await page.request.get(`${origin(null)}/api/health`);
  const { env } = (await health.json()) as { env: string };
  test.skip(env !== "preview", "only staging (preview) is hidden as a whole");
  for (const subdomain of [null, "kitchen", "store", "admin", "pos"]) {
    const response = await page.goto(`${origin(subdomain)}/`);
    expect(response?.headers()["x-robots-tag"], subdomain ?? "landing").toBe("noindex");
  }
});

test("an app that is not live shows only its holding page, and its APIs answer 404", async ({ page }) => {
  const notLive: string[] = [];
  for (const subdomain of ["kitchen", "store", "admin", "pos"]) {
    if (!(await isLive(page, subdomain))) notLive.push(subdomain);
  }
  test.skip(notLive.length === 0, "every app is live in this deployment");
  for (const subdomain of notLive) {
    for (const path of ["/", "/sign-in", "/account"]) {
      const response = await page.goto(`${origin(subdomain)}${path}`);
      expect(response?.status(), `${subdomain}${path}`).toBe(200);
      expect(response?.headers()["x-robots-tag"]).toBe("noindex");
      await expect(page.getByRole("link", { name: "Go to Makola Marketplace" })).toBeVisible();
    }
    expect((await page.request.get(`${origin(subdomain)}/api/me`)).status()).toBe(404);
  }
});

test("/admin on a customer host moves to the back office for that division", async ({ page }) => {
  test.skip(!(await isLive(page, "kitchen")) || !(await isLive(page, "admin")), "Kitchen or back office not live");
  // Followed in the browser, like a visitor would.
  const response = await page.goto(`${origin("kitchen")}/admin/orders?view=today`);
  // The chain's first hop is the permanent move; admin. may then send a visitor to sign-in.
  let first = response?.request();
  while (first?.redirectedFrom()) first = first.redirectedFrom()!;
  expect(first?.url()).toBe(`${origin("kitchen")}/admin/orders?view=today`);
  const moved = await first?.response();
  expect(moved?.status()).toBe(308);
  expect(await moved?.headerValue("location")).toBe(`${origin("admin")}/kitchen/orders?view=today`);
  expect(new URL(page.url()).host).toBe(new URL(origin("admin")).host);
});

test("a spoofed X-Forwarded-Host is ignored", async ({ page }) => {
  test.skip(!IS_LOCAL, "deployments sit behind their own proxy");
  await page.setExtraHTTPHeaders({ "x-forwarded-host": `admin.${ROOT}` });
  const response = await page.goto(`${origin(null)}/api/health`);
  expect(((await response?.json()) as { app: string }).app).toBe("landing");
});

test("unknown hosts get a plain 404", async ({ page }) => {
  test.skip(!IS_LOCAL, "only meaningful against a local server");
  const response = await page.goto("http://127.0.0.1:3000/");
  expect(response?.status()).toBe(404);
  expect(await response?.text()).toBe("Not found");
});

test("security headers are sent", async ({ page }) => {
  const response = await page.goto(`${origin(null)}/`);
  const headers = response?.headers() ?? {};
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("the 404 page answers 404, suits the host, and staff hosts link only home", async ({ page }) => {
  const landing = await page.goto(`${origin(null)}/no-such-page`);
  expect(landing?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We couldn't find that page." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "Order from the Kitchen" })).toBeVisible();

  const kitchen = await page.goto(`${origin("kitchen")}/menu/no-such-dish`);
  expect(kitchen?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "That's not on the menu." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to the menu" })).toBeVisible();

  const admin = await page.goto(`${origin("admin")}/no-such-page`);
  expect(admin?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Back to Admin" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Kitchen|Marketplace/ })).toHaveCount(0);
});
