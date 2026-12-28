# End-to-end tests

Playwright tests run against a built app: run `pnpm build` first. Locally, Playwright
starts `pnpm start` for you, or reuses a server already running on port 3000.

| Command                  | Project(s)                                 | What it checks                                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm test:hosts`        | `hosts`                                    | Hostname routing for the five apps (DOMAIN §2): each host serves its own app, internal route trees are unreachable, `/admin` on a customer host redirects (308), unknown hosts get 404, staff hosts are not indexed, security headers                                                                                                                        |
| `pnpm test:ui`           | `ui`                                       | The component gallery on `admin./_gallery` (M1.7): axe WCAG 2.2 AA in each design language, keyboard and screen-reader behaviour of every interactive primitive, and 404 on the other hosts                                                                                                                                                                  |
| `pnpm test:auth`         | `auth`                                     | Sign-in and sessions (M1.8, SECURITY §12.9): landing after sign-in, the selector and the none-assigned screen, safe `next`, uniform errors, 403 pages, one sign-in across `admin.` and `pos.` and one sign-out for both, handoff refusals (customer or foreign `Origin`, replay), the realtime token, TOTP enrolment and challenge, the customer reset email |
| `pnpm test:auth-cookies` | `auth-cookies-chrome`, `-edge`, `-firefox` | Cookie rules in three browsers (DOMAIN §3): one customer sign-in on `kitchen.` and `store.`, staff hosts ignore it, staff cookies host-only, all session cookies HttpOnly, staff cannot sign in on a customer site                                                                                                                                         |
| `pnpm test:landing`      | `behaviour`, `video-*`                     | Landing page behaviour (UI_UX §2.3), the Kitchen menu and checkout, the Store site (M5.2), and the hero video playing in Chromium, installed Chrome, installed Edge, Firefox and WebKit                                                                                                                                                                                                                             |
| `pnpm test:visual`       | `visual`                                   | Retired for this app by ADR-049 (the landing page no longer reproduces the reference). Runs only with `MAKOLA_VISUAL_TARGET` pointing at the reference page; otherwise every test is skipped                                                                                                                                                                 |
| `--project=security`     | `security`                                 | The enforced CSP (M3.8, ADR-077): headers and a fresh nonce per host, `form-action`, Stripe only on the Pay page, no CSP violation on the main customer and staff pages (collected across every navigation), the report endpoint, the legal pages and their links. Run it against a production build too (`MAKOLA_E2E_ROOT=localtest.me:3100` with `next build` and `next start --port 3100`), because `next dev` allows eval |
| `--project=reports`      | `reports`                                  | Reports (M3.4, ADR-078) as `kmanager` with two-step sign-in: today's key figures, the Money card and the By item CSV equal the order tables; the chart by keyboard; axe on three tabs; a backwards range refused; the Kitchen and the Store together or one, with a two-part order counted once (a Store role lent to `kmanager` for the test); `kstaff` refused |
| `--project=promotions`  | `promotions`                               | Promotions (M3.5, ADR-079) as `kmanager` with two-step sign-in: an offer on one dish, a $5 promo code and a banner; the menu shows the banner and the offer; checkout applies the code; axe on the admin page and checkout; `kstaff` sees promotions read-only. Every row it makes is deleted |
| `--project=stock`        | `stock`                                    | Stock and the audit log (M3.7, ADR-080) as `kmanager` and `admin` with two-step sign-in: a drink set to track stock is sold out on the menu, receiving brings it back, waste needs a reason, a count sets the figure, Adjustments lists the waste; the admin finds the receipt in the audit log and the manager cannot open it; axe. The `pos` project also adds items to an open order and finds the add-on ticket on the KDS. |
| `--project=devices`      | `admin-devices` | Devices (ADR-091) as `kmanager` with two-step sign-in: the Kitchen's displays only; then, with `devices.manage` given for the run, tills and displays in one list with the type filter; a till renamed, given a code and deleted. Every row it makes is deleted. |
| `--project=suppliers`    | `admin-suppliers` | Suppliers and Receive items (ADR-110, ADR-112) as `kmanager` with two-step sign-in: a supplier added and found; a delivery with a scanned invoice, from a photo and with a camera (the full Chromium plays a picture of an invoice); its details and payments; one taken back; switched off and no longer offered; `kstaff` refused; axe. Puts the drink's setting and stock back and removes its own suppliers and deliveries. `MAKOLA_SHOTS=<folder>` saves pictures |
| `--project=purchasing`   | `admin-purchasing` | Purchase orders (ADR-115) as `kmanager` with two-step sign-in: drafted, printed, copied and marked as ordered; received in two parts, from Stock and from its page; another price on the invoice; the next one offered at the last cost, changed and cancelled; phone width; axe. Puts the drink's setting and stock back and removes its own supplier, orders and deliveries |
| `--project=transfers`    | `admin-transfers` | Transfers (ADR-119) as `smanager` with two-step sign-in, who runs the Kitchen too for the spec: moved from the Store, too many refused, added or used, the cost, Stock history, found by any item, undone; phone width; axe. Removes its transfer, its stock changes and the extra role. Not at the same time as `store-admin`, `store-display` or `admin-import` |
| `--project=store-admin`  | `admin-store` | The Store in Admin (M5.1, ADR-083) as `smanager` with two-step sign-in: only the Store's pages (Kitchen pages refuse it, and the Kitchen's staff are refused the Store), packs with barcode and SKU, a taken code, search by scan, receiving stock, a product both divisions sell keeping its own price, an order the Kitchen never lists. Then, with a Kitchen role lent for each test, the pages of both (ADR-093): Orders, Stock, Products, Promotions and Staff in one list, and the Kitchen or Store dropdown of the settings pages. Last, with the admin role lent, the Zelle code in Settings (ADR-111). |
| `--project=pos-checkout` | `pos-checkout` | Checkout on the till (ADR-096) as `unified` on its own till: scanned barcodes (set for the run), an unknown code, quantity and weight on the keypad, the top bar in one place on both sides, the starting side set in Admin, one cart on both sides, a waiting sale, cash with change, a lost answer that never charges twice, card, an earlier unpaid order, five screen sizes and axe. `MAKOLA_SHOTS=<folder>` saves a picture of each step. |
| `--project=pos-tender`   | `pos-tender` | The payment (ADR-109) as `unified` on its own till: the top bar and sidebar stay in place and leave it when used, seven screen sizes with every button in view, notes with their counts, the keypad, the keyboard, a scan that is ignored, one sale paid by card, check, direct pay and cash, a split, the More menu, a lost connection, the lock over the window, EBT SNAP off and (for its own test) on, the customer's screen beside the till (ADR-111), and axe. `MAKOLA_SHOTS=<folder>` saves a picture of each step. |
| `--project=pos-customer` | `pos-customer` | Who a Checkout sale is for (ADR-151) as `unified` on its own till: found by name, last four digits, email and whole number, with numbers partly hidden; keyboard and tap; a blocked customer; nobody found and a new customer; searching and a failed search; the pickup calendar in the window's place; four screen sizes and axe; the sale saved for the customer picked; a cashier who may not add customers; the Order side's list, which hides part of the numbers too; the Extras window with a refused code and a good one. Its customers with an order stay until `pnpm db:clean-test`. `MAKOLA_SHOTS=<folder>` saves pictures |
| `--project=pos-scan` | `pos-scan` | Scanning (ADR-152) as `unified` on its own till, at a scanner's speed: Enter, Tab or nothing after the code, a slow scanner, short and long UPC, a scan over an open window, during a payment, from the customer's name and on the locked till, and a product code typed by hand. Lends two packs a barcode |
| `--project=product-codes` | `admin-product-codes` | Barcode and Product code (PLU) on the product form (ADR-153), for a dish and a grocery, as an admin of its own (`e2e-barcodes`): a scan with the cursor elsewhere, a code in use, two sizes, a later save; phone width and axe. Its drafts are deleted at the end. `MAKOLA_SHOTS=<folder>` saves pictures |
| `--project=stock-tablet` | `stock-tablet` | The stock tablet (ADR-156), with an admin and an employee of its own: paired from Devices, a PIN set with a password, a blind count, the lock, approval into the stock, a delivery, a room check |
| `--project=admin-import` | `admin-import` | Store products from a spreadsheet (M5.7, ADR-098) as `smanager` with two-step sign-in: a row with a problem stops the import, the preview (new, skipped, the category it adds), the import as drafts with packs, prices, barcodes, category and stock, and the same file again adds nothing. Archives its own products and category. `MAKOLA_SHOTS=<folder>` saves a picture of each step. |
| `--project=till-mixed`   | `till-mixed` | One phone order with a Kitchen dish and a Store grocery (M5.6, ADR-094/095) as `unified` on its own till: each display shows only its own part (the Kitchen ticket says the Store part is handled separately, the Store ticket says how far the Kitchen part is), the Store part is packed with a tick, one cash payment at the till pays the whole order, and both tickets then say Paid. Puts the stock, hours and devices back. |
| `--project=a11y`         | `a11y`                                     | axe (WCAG 2.2 AA) on the main customer pages (with reduced motion, so nothing is mid-reveal) and on the staff sign-in and Kitchen pages as `kstaff` (M3.8) |
| `pnpm test:e2e`          | all                                        | Everything above                                                                                                                                                                                                                                                                                                                                             |

Browsers: `pnpm exec playwright install chromium firefox webkit`. The `video-chrome`,
`video-edge` and `auth-cookies-*` projects use the installed Chrome and Edge.

Hosts are `*.localtest.me:3000` (DOMAIN §3), which needs public DNS. The `auth`
projects also need the local database (`pnpm db:start`, demo staff seed
`supabase/seed/03_dev_staff.sql`) and read Mailpit on port 55324. They write
accounts, sessions and audit rows to that database; `pnpm db:reset` clears them.

Playwright's WebKit build on Windows and Linux is not Safari. Safari on macOS and
iOS is checked by hand before launch.

## Visual baselines

The files in `reference/` are screenshots of the **reference landing page**, not of
this app. Every capture uses a fixed clock (Wednesday 16 December 2026, 2:00 PM in
Houston), the America/Chicago time zone, device scale factor 1, and `screenshot.css`,
which hides the hero video and its poster (the video frame is excluded from the
comparison). The scroll states are: at rest (full page), condensed header (150px),
nav tucked (1400px) and nav returned (scrolled back up to 1200px).

To capture them again, serve the reference landing page folder with any static file
server (module scripts do not run from `file://`), then run:

```sh
MAKOLA_VISUAL_TARGET=http://127.0.0.1:8123/ pnpm exec playwright test --project=visual --update-snapshots=all
```

Never update the baselines from this app: that would make the comparison test
nothing. Without `MAKOLA_VISUAL_TARGET` the spec always checks this app.

The remaining differences come from the product and category photos, which this
app serves through `next/image` (AVIF/WebP at quality 75) instead of the original
JPEGs. Text, layout and header states match exactly.

## In CI

`.github/workflows/ci.yml` starts the local Supabase stack, writes `.env.local` from it,
runs `pnpm check` and `pnpm build`, and then runs these projects against the
**production build**, with **one worker** (the staff tests share the demo accounts and
their two-step sign-in):

`hosts`, `security`, `auth`, `behaviour`, `admin`, `kds`, `pos`, `settings`,
`customers`, `staff`, `reports`, `promotions`, `stock`, `stock-tablet`, `store-admin`, `devices`, `order-parts`, `store-display`, `admin-import`, `till-mixed`, `pos-checkout`, `pos-tender`, `pos-customer`, `pos-scan`, `a11y`, `ui`, `video-chromium`.

**Never run two of these at the same time against one database.** `settings`, `stock`, `promotions`,
`reports`, `pos`, `pos-checkout`, `pos-tender`, `pos-customer`, `pos-scan` and `till-mixed` change the Kitchen's opening hours and put them back, and several reset the same
account's authenticator. Side by side, one saves the other's temporary hours and the Kitchen stays open all
day afterwards (pgTAP `01_business_structure` then fails).

Not run in CI: `visual` (retired, ADR-049), the `auth-cookies-*` and other `video-*`
projects (they need installed Chrome, Edge, Firefox or WebKit) and `payments`
(they need Stripe test keys). Run locally the same way: add `--workers=1` when a run
includes staff projects.

A page compiled on first visit by the dev server can be slower than a test expects;
a production build has no such delay. A test that acts before the page has hydrated
retries the action (`expect(async () => { … }).toPass()`).

## Sign-in in tests: CAPTCHA protection is on

The local Supabase Auth has CAPTCHA protection on, with Cloudflare's test secret that
refuses every token (`supabase/config.jsonc`, ADR-081). The app signs in, signs up and
resets passwords with the server key, which passes; a call with only the publishable key
is refused. So:

- **No test, helper or script may call `auth.signInWithPassword`, `auth.signUp` or
  `resetPasswordForEmail` with the publishable key.** Sign in through the app's own pages
  (`e2e/auth-helpers.ts`).
- Every sign-in test therefore proves that no sign-in path depends on a Turnstile token.
- `security` has the opposite check: a direct password sign-in, sign-up and reset sent to
  Supabase Auth are each refused with `captcha_failed`.

Tests added with ADR-081: `settings` changes a sales tax rate as the admin and back, and
shows a manager has no tax section; `staff` resets a manager's two-step sign-in, after
which the manager sets up an authenticator again.


## Other environments

Set `MAKOLA_E2E_ROOT` (for example `staging.makolamarketplace.com`) and
`MAKOLA_E2E_SCHEME=https` to run the host and behaviour tests against a deployment.
No local server is started then. `pnpm test:deployed` runs the `hosts` project, which
reads `live` from each host's `/api/health`: apps behind the launch gate (ADR-048) must
show their holding page, and the `/admin` redirect is checked only when the Kitchen and
the back office are live. The `Deploy` workflow runs it after every deployment.

To check the launch gate locally: `pnpm build`, then `MAKOLA_LIVE_APPS=landing,kitchen pnpm start`
and `pnpm test:hosts` (it reuses the running server).

## The demo products are for sale while a run lasts

Specs order, search and count a few demo items: Bottled Water (Kitchen and Store), Goat Meat, Roasted
Peanuts, and the Kitchen's Drinks, Sides, Soups, Goat Meat, Fried Rice and Waakye categories. When the
local catalogue is also used for real work, some may be archived. `demo-shelf.ts` (Playwright's global
set-up) puts back on sale those that are, and archives them again, with their old dates, when the run
ends. On a fresh database it changes nothing. A run that is killed is put right at the end of the next one.

In a new spec, do not count what a real shelf holds or name what a list shows only while it is short (the
Store's side lists four categories and four brands): make your own, like the `shelf` in
`store-site.spec.ts`. If you need another demo item, add it to the lists in `demo-shelf.ts`.

## Cleaning up after test runs

Specs that place orders cancel the ones still open when they end, with `cancelOpenOrders`
in `order-helpers.ts`: the same transition staff use, run as the seeded admin, so stock comes
back and the Dashboard's figures (ADR-132) do not climb from run to run. Pick the run's orders
by its till (`d.name`) or its own contact address, never by `@example.test` alone: other specs
may be running at the same time. A part paid online by card is left alone.

The tests still leave orders (with `@example.test` contact emails), devices (names ending in a run stamp such as ` mxxrq251`) and customers with `@example.test` addresses (sign-ups and guests) in the local database. To remove them and everything that depends on them:

```
pnpm db:clean-test            # dry run: shows what would go
pnpm db:clean-test --apply    # deletes; cannot be undone
pnpm db:clean-test --run=mxxrq251    # one till run only (add --apply to delete)
```

It runs only against `127.0.0.1` / `localhost`, gives the removed stock movements back to stock on hand, and keeps the audit log. Your own orders, devices without a stamp, staff accounts and any customer who still has an order are left alone.

