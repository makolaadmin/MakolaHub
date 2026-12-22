# End-to-end tests

Playwright tests run against a built app: run `pnpm build` first. Locally, Playwright
starts `pnpm start` for you, or reuses a server already running on port 3000.

| Command                  | Project(s)                                 | What it checks                                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm test:hosts`        | `hosts`                                    | Hostname routing for the five apps (DOMAIN §2): each host serves its own app, internal route trees are unreachable, `/admin` on a customer host redirects (308), unknown hosts get 404, staff hosts are not indexed, security headers                                                                                                                        |
| `pnpm test:ui`           | `ui`                                       | The component gallery on `admin./_gallery` (M1.7): axe WCAG 2.2 AA in each design language, keyboard and screen-reader behaviour of every interactive primitive, and 404 on the other hosts                                                                                                                                                                  |
| `pnpm test:auth`         | `auth`                                     | Sign-in and sessions (M1.8, SECURITY §12.9): landing after sign-in, the selector and the none-assigned screen, safe `next`, uniform errors, 403 pages, one sign-in across `admin.` and `pos.` and one sign-out for both, handoff refusals (customer or foreign `Origin`, replay), the realtime token, TOTP enrolment and challenge, the customer reset email |
| `pnpm test:auth-cookies` | `auth-cookies-chrome`, `-edge`, `-firefox` | Cookie rules in three browsers (DOMAIN §3.8): one customer sign-in on `kitchen.` and `store.`, staff hosts ignore it, staff cookies host-only, all session cookies HttpOnly, staff cannot sign in on a customer site                                                                                                                                         |
| `pnpm test:landing`      | `behaviour`, `video-*`                     | Landing page behaviour (UI_UX §2.3) and the hero video playing in Chromium, installed Chrome, installed Edge, Firefox and WebKit                                                                                                                                                                                                                             |
| `pnpm test:visual`       | `visual`                                   | Retired for this app by ADR-049 (the landing page no longer reproduces the reference). Runs only with `MAKOLA_VISUAL_TARGET` pointing at the reference page; otherwise every test is skipped                                                                                                                                                                 |
| `--project=security`     | `security`                                 | The enforced CSP (M3.8, ADR-077): headers and a fresh nonce per host, `form-action`, Stripe only on the Pay page, no CSP violation on the main customer and staff pages (collected across every navigation), the report endpoint, the legal pages and their links. Run it against a production build too (`MAKOLA_E2E_ROOT=localtest.me:3100` with `next build` and `next start --port 3100`), because `next dev` allows eval |
| `--project=reports`      | `reports`                                  | Reports (M3.4, ADR-078) as `kmanager` with two-step sign-in: today's key figures, the Money card and the By item CSV equal the order tables; the chart by keyboard; axe on three tabs; a backwards range refused; `kstaff` refused |
| `--project=promotions`  | `promotions`                               | Promotions (M3.5, ADR-079) as `kmanager` with two-step sign-in: an offer on one dish, a $5 promo code and a menu banner; the menu shows the banner and the offer; checkout applies the code; axe on the admin page and checkout; `kstaff` sees promotions read-only. Every row it makes is deleted |
| `--project=stock`        | `stock`                                    | Stock and the audit log (M3.7, ADR-080) as `kmanager` and `admin` with two-step sign-in: a drink set to track stock is sold out on the menu, receiving brings it back, waste needs a reason, a count sets the figure, Adjustments lists the waste; the admin finds the receipt in the audit log and the manager cannot open it; axe. The `pos` project also adds items to an open order and finds the add-on ticket on the KDS. |
| `--project=a11y`         | `a11y`                                     | axe (WCAG 2.2 AA) on the main customer pages (with reduced motion, so nothing is mid-reveal) and on the staff sign-in and Kitchen pages as `kstaff` (M3.8) |
| `pnpm test:e2e`          | all                                        | Everything above                                                                                                                                                                                                                                                                                                                                             |

Browsers: `pnpm exec playwright install chromium firefox webkit`. The `video-chrome`,
`video-edge` and `auth-cookies-*` projects use the installed Chrome and Edge.

Hosts are `*.localtest.me:3000` (DOMAIN §3.8), which needs public DNS. The `auth`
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

## Other environments

Set `MAKOLA_E2E_ROOT` (for example `staging.makolamarketplace.com`) and
`MAKOLA_E2E_SCHEME=https` to run the host and behaviour tests against a deployment.
No local server is started then. `pnpm test:deployed` runs the `hosts` project, which
reads `live` from each host's `/api/health`: apps behind the launch gate (ADR-048) must
show their holding page, and the `/admin` redirect is checked only when the Kitchen and
the back office are live. The `Deploy` workflow runs it after every deployment.

To check the launch gate locally: `pnpm build`, then `MAKOLA_LIVE_APPS=landing,kitchen pnpm start`
and `pnpm test:hosts` (it reuses the running server).

## Cleaning up after test runs

The tests leave orders (with `@example.test` contact emails), devices (names ending in a run stamp such as ` mxxrq251`) and customers with `@example.test` addresses (sign-ups and guests) in the local database. To remove them and everything that depends on them:

```
pnpm db:clean-test            # dry run: shows what would go
pnpm db:clean-test --apply    # deletes; cannot be undone
```

It runs only against `127.0.0.1` / `localhost`, gives the removed stock movements back to stock on hand, and keeps the audit log. Your own orders, devices without a stamp, staff accounts and any customer who still has an order are left alone.

