import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (ARCHITECTURE §12.3).
 *
 * - `hosts`: hostname routing for the five apps (DOMAIN §2).
 * - `visual`: landing page screenshots against the reference baselines in
 *   e2e/reference (M1.6). See e2e/README.md for how baselines are captured.
 * - `behaviour`: landing page behaviour checklist (UI_UX §2.3), the Kitchen menu register (ADR-049) and the Store site (M5.2).
 * - `video-*`: the hero video plays in each browser engine (FR-L-07). The
 *   chrome and msedge projects use the installed browsers.
 * - `ui`: the component gallery on admin./_gallery: axe (WCAG 2.2 AA) per
 *   design language and the keyboard contract of each primitive (M1.7).
 * - `auth`: customer accounts and unified staff identity against the local
 *   stack and its demo staff (M1.8). `auth-cookies-*`: the cross-subdomain
 *   cookie checks in Chrome, Edge and Firefox (`pnpm test:auth-cookies`).
 *
 * Tests run against `MAKOLA_E2E_ROOT` (default localtest.me:3000, DOMAIN §3). Locally the
 * production server is started for you; run `pnpm build` first.
 */
const root = process.env.MAKOLA_E2E_ROOT ?? "localtest.me:3000";
const scheme = process.env.MAKOLA_E2E_SCHEME ?? "http";
const isLocal = /^(localhost|localtest\.me)(:\d+)?$/.test(root);

export default defineConfig({
  testDir: "e2e",
  // The demo items the specs name are for sale while a run lasts.
  globalSetup: "./e2e/demo-shelf.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  outputDir: "test-results",
  snapshotPathTemplate: "{testDir}/reference/{arg}{ext}",
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.005, animations: "disabled", caret: "hide", scale: "css" },
  },
  use: {
    baseURL: `${scheme}://${root}`,
    timezoneId: "America/Chicago",
    locale: "en-US",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "hosts", testMatch: /hosts\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    {
      name: "visual",
      testMatch: /landing-visual\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], deviceScaleFactor: 1 },
    },
    {
      name: "admin",
      testMatch: /admin-(products|orders)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 }, // sign-in, as for auth
    },
    {
      // kds.spec also enrols gmanager in two-step sign-in, as admin-products does:
      // it runs after the admin project so the two enrolments never race.
      name: "kds",
      testMatch: /kds\.spec\.ts/,
      dependencies: ["admin"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // pos.spec pairs its own till and screen; it runs after kds.spec, whose
      // set-up revokes every device of earlier runs.
      name: "pos",
      testMatch: /[\\/]pos\.spec\.ts/,
      dependencies: ["kds"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      expect: { timeout: 15_000 },
    },
    {
      // Checkout on the till (ADR-096): its own till, and only the `unified` cashier.
      name: "pos-checkout",
      testMatch: /pos-checkout\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
      expect: { timeout: 15_000 },
    },
    {
      // The tender window (ADR-109): its own till. It opens both outlets all day and lends the same
      // two packs a barcode, so it never runs beside pos-checkout.
      name: "pos-tender",
      testMatch: /pos-tender\.spec\.ts/,
      dependencies: ["pos-checkout"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
      expect: { timeout: 15_000 },
    },
    {
      // Who a Checkout sale is for (ADR-151): its own till and customers. It opens both outlets all day
      // and lends a pack a barcode, so it never runs beside pos-checkout or pos-tender.
      name: "pos-customer",
      testMatch: /pos-customer\.spec\.ts/,
      dependencies: ["pos-tender"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
      expect: { timeout: 15_000 },
    },
    {
      // Scanning on the till (ADR-152): its own till. It opens both outlets all day and lends two packs
      // a barcode, so it never runs beside pos-checkout, pos-tender or pos-customer.
      name: "pos-scan",
      testMatch: /pos-scan\.spec\.ts/,
      dependencies: ["pos-customer"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
      expect: { timeout: 15_000 },
    },
    {
      // The Store in Admin (M5.1): smanager enrols two-step sign-in, and no other spec uses it.
      name: "store-admin",
      testMatch: /admin-store\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Devices (ADR-091): kmanager enrols two-step sign-in, as the settings project does.
      name: "devices",
      testMatch: /admin-devices\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // M5.6: a mixed phone order from the till on the Kitchen and Store displays, paid once.
      // Opens both outlets all day, as pos does: never beside pos, pos-checkout or settings.
      name: "till-mixed",
      testMatch: /till-mixed\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // M5.5: the Store's packing display (ADR-095). smanager enrols two-step sign-in, as
      // store-admin does; with one worker the two never overlap. Revokes only its own screens.
      name: "store-display",
      testMatch: /store-display\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // M5.7: Store products from a spreadsheet (ADR-098). smanager enrols two-step sign-in
      // (prices need it), as store-display does. Archives only its own products and category.
      name: "admin-import",
      testMatch: /admin-import\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // M5.4: a missing item taken out of a mixed order (sstaff, no two-step sign-in).
      name: "order-parts",
      testMatch: /order-parts\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Opening hours and Ordering (M3.1): kmanager enrols two-step sign-in, as auth.spec
      // does, so it runs after the auth project.
      name: "settings",
      testMatch: /admin-settings\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Customers (M3.2): kmanager enrols two-step sign-in, as the settings project does.
      name: "customers",
      testMatch: /admin-customers\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Reports (M3.4): kmanager enrols two-step sign-in, as the customers project does.
      name: "reports",
      testMatch: /admin-reports\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"], acceptDownloads: true },
      expect: { timeout: 15_000 },
    },
    {
      // Staff (M3.3): the admin and kmanager enrol two-step sign-in, as the customers project does.
      name: "staff",
      testMatch: /admin-staff\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Promotions (M3.5, ADR-079): kmanager enrols two-step sign-in, as the reports project does.
      name: "promotions",
      testMatch: /admin-promotions\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Stock and the audit log (M3.7, ADR-080): kmanager and admin enrol two-step sign-in.
      name: "stock",
      testMatch: /admin-stock\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Online card payment in Stripe test mode (M3.6, ADR-074): skipped without test keys.
      // kmanager enrols two-step sign-in, as the settings project does.
      name: "payments",
      testMatch: /checkout-payments\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Suppliers (ADR-110): kmanager enrols two-step sign-in, as the settings project does.
      name: "suppliers",
      testMatch: /admin-suppliers\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The pay run (ADR-134): kmanager enrols two-step sign-in, as the suppliers project does.
      name: "pay-run",
      testMatch: /admin-pay-run\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Purchase orders (ADR-115): kmanager enrols two-step sign-in, as the suppliers project does.
      name: "purchasing",
      testMatch: /admin-purchasing\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The stock tablet (ADR-156): the spec owns its admin and its employee.
      name: "stock-tablet",
      testMatch: /stock-tablet\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Transfers (ADR-119): smanager enrols two-step sign-in, as the store-admin project does.
      name: "transfers",
      testMatch: /admin-transfers\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Assets (ADR-108): kmanager, made an admin for the spec, enrols two-step sign-in, as the
      // settings project does; the owner's admin and gmanager are never reset.
      name: "assets",
      testMatch: /admin-assets\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"], acceptDownloads: true },
      expect: { timeout: 15_000 },
    },
    {
      // Finance (ADR-113): an admin of the spec's own (e2e-finance) enrols two-step sign-in, so no
      // seeded account's authenticator is touched.
      name: "finance",
      testMatch: /admin-finance\.spec\.ts/,
      dependencies: ["auth"],
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The Dashboard (ADR-125): an admin of the spec's own (e2e-dashboard) enrols two-step sign-in,
      // so no seeded account's authenticator is touched; the spec only reads.
      name: "dashboard",
      testMatch: /admin-dashboard\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The Products bulk bar (owner report, 2026-12-24): an admin of the spec's own (e2e-products);
      // it moves one Kitchen dish between Hidden and Drafts only, and puts it back.
      name: "products-bulk",
      testMatch: /admin-products-bulk\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Deleting archived products (ADR-147): an admin of the spec's own (e2e-delete) and three
      // products of its own, all gone at the end.
      name: "products-delete",
      testMatch: /admin-products-delete\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The two codes on the product form (ADR-153): an admin of the spec's own (e2e-barcodes) and drafts it deletes.
      name: "product-codes",
      testMatch: /admin-product-codes\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // The landing page set in Admin (ADR-149): an admin of the spec's own (e2e-landing). What was
      // saved before is put back at the end, and its photos are gone.
      name: "landing-admin",
      testMatch: /admin-landing\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    {
      // Asset labels and room checks (ADR-128): an admin of the spec's own (e2e-checks), its own room,
      // store and three assets; a photo of a printed label as the camera.
      name: "room-checks",
      testMatch: /admin-room-checks\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      expect: { timeout: 15_000 },
    },
    { name: "ui", testMatch: /ui-gallery\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    // The enforced CSP and security headers (M3.8, ADR-077): no page may report a violation.
    { name: "security", testMatch: /security\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    // axe on the real customer and staff screens (M3.8).
    { name: "a11y", testMatch: /a11y\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    {
      name: "auth",
      testMatch: /auth(-cookies)?\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      // Sign-ins hash passwords; under parallel workers they outlast the 5 s default.
      expect: { timeout: 15_000 },
    },
    {
      name: "auth-cookies-chrome",
      testMatch: /auth-cookies\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
    {
      name: "auth-cookies-edge",
      testMatch: /auth-cookies\.spec\.ts/,
      use: { ...devices["Desktop Edge"], channel: "msedge" },
    },
    { name: "auth-cookies-firefox", testMatch: /auth-cookies\.spec\.ts/, use: { ...devices["Desktop Firefox"] } },
    {
      // The Ask button in Admin's sidebar (owner request, 2026-12-24): kstaff needs no two-step sign-in.
      name: "ask",
      testMatch: /admin-ask\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "behaviour",
      testMatch: /(landing-behaviour|reader|kitchen-register|kitchen-checkout|joint-checkout|store-site)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    { name: "video-chromium", testMatch: /landing-video\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    {
      name: "video-chrome",
      testMatch: /landing-video\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
    {
      name: "video-edge",
      testMatch: /landing-video\.spec\.ts/,
      use: { ...devices["Desktop Edge"], channel: "msedge" },
    },
    { name: "video-firefox", testMatch: /landing-video\.spec\.ts/, use: { ...devices["Desktop Firefox"] } },
    { name: "video-webkit", testMatch: /landing-video\.spec\.ts/, use: { ...devices["Desktop Safari"] } },
  ],
  webServer: isLocal
    ? {
        command: "pnpm start",
        url: `${scheme}://${root}/api/health`,
        reuseExistingServer: true,
        timeout: 60_000,
      }
    : undefined,
});
