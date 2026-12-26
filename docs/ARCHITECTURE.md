# Architecture

> Status: **Phase 0 specification, version 2** (2026-12-19, after the architecture review).
>
> Related: [DECISIONS.md](DECISIONS.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md), [DOMAIN_AND_ENVIRONMENT_SETUP.md](DOMAIN_AND_ENVIRONMENT_SETUP.md), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), [ARCHITECTURE_REVIEW.md](ARCHITECTURE_REVIEW.md).

## 1. System overview

```mermaid
flowchart LR
  subgraph Browsers
    C1[Customer<br/>makolamarketplace.com]
    C2[Customer<br/>kitchen.makolamarketplace.com]
    C3[Customer<br/>store… (Phase 5)]
    S1[Staff & admins<br/>admin.makolamarketplace.com]
    K1[KDS screens<br/>admin…/kds]
    P1[Cashier<br/>pos.makolamarketplace.com]
  end

  subgraph Vercel["Vercel — one Next.js 16 deployment (apps/web)"]
    PX[proxy.ts<br/>host → app, session refresh]
    L[landing route tree]
    K[kitchen route tree<br/>customer storefront]
    ST[store route tree<br/>groceries]
    AD[admin route tree<br/>back office + KDS]
    POS[pos route tree]
    WH[/api/webhooks/*]
  end

  subgraph Supabase["Supabase (one project per environment)"]
    AUTH[Auth]
    PG[(Postgres<br/>public · api · private<br/>RLS)]
    RT[Realtime<br/>data-free signals]
    STO[Storage<br/>product-images]
    EF[Edge Function<br/>notification sender]
  end

  subgraph Site["Location network"]
    BR[Makola Local Bridge<br/>Windows service — ADR-029 proposed]
    PR[Printers]
  end

  STRIPE[Stripe<br/>Phase 3]
  SMTP[SMTP: Google Workspace]

  C1 & C2 & C3 & S1 & K1 & P1 --> PX
  PX --> L & K & ST & AD & POS
  K & ST & AD & POS -->|server: @makola/database| PG
  K & ST & AD & POS -->|cookies| AUTH
  AD -->|signed uploads| STO
  C2 -->|images| STO
  K1 & S1 & P1 -.->|signals| RT
  PG --> RT
  BR -->|HTTPS RPC + WSS, outbound only| PG
  BR -.-> RT
  BR --> PR
  STRIPE --> WH --> PG
  EF --> SMTP
  PG -->|outbox| EF
```

## 2. Application boundaries

| App | Host | Audience | Owns | Must not |
|---|---|---|---|---|
| **landing** | `makolamarketplace.com` | Public | Brand page (reproduction); links into the Kitchen and the Store | Hold auth sessions; reach the database, except an optional public read of opening hours (Phase 3) |
| **kitchen** | `kitchen.` | Customers | Kitchen storefront in the reference storefront style (ADR-041): menu, cart, checkout, tracking, account (orders, favourites, profile) | Host any staff surface (requests to `/admin` redirect to `admin.`); show Store data |
| **store** | `store.` | Customers | The Store storefront in the Kitchen's frame (ADR-084), sharing the customer session and cart with `kitchen.` (ADR-040); a holding page in production until M5.7 | Host staff surfaces |
| **admin** | `admin.` | Staff and admins (separate staff accounts) | Back office: `/kitchen/…` (catalogue, orders, Kitchen display setup, customers, staff, reports, settings), `/store/…` (the same modules for the Store, M5.1), `/platform/…`, devices, printers, print routes, print queue; paired KDS displays at `/kds` (ADR-028, ADR-042) | Contain POS register logic; accept customer sessions |
| **pos** | `pos.` | Cashiers, POS supervisors | Unified register: cross-division catalogue, cart, customer selection, submit, payment recording, live order status, unpaid list, history | Catalogue or price editing (that belongs to the back office) |

All business rules (pricing, availability, order creation, transitions, print routing) live in the **database order core** plus the shared packages. The apps differ only in UI, the operational context they pass, and the permissions they require.

## 3. Repository structure

```
makolaRev/
├─ apps/
│  ├─ web/
│  │  ├─ next.config.ts           root env loading, headers, images, transpilePackages
│  │  ├─ public/media/landing/    landing photos and hero video encodes (ADR-018); served at /media/…
│  │  ├─ public/media/brand/      tab icon shared by every app
│  │  ├─ src/proxy.ts             host resolution + rewrite + session refresh
│  │  ├─ src/instrumentation.ts   env validation at startup (Node-only part in instrumentation-node.ts)
│  │  ├─ src/lib/                 current-app.ts (getCurrentApp), metadata.ts
│  │  └─ src/app/
│  │     ├─ landing/              layout.tsx (brand fonts), page.tsx, content.ts
│  │     ├─ kitchen/              menu, product, cart, checkout, orders/[token], account/*, auth/*
│  │     ├─ store/                page.tsx, products/[slug], account pages (ADR-084)
│  │     ├─ admin/                sign-in, kitchen/*, store/* (P5), platform/*, devices, printers,
│  │     │                        print-routes, print-queue, kds (paired display), kitchen/displays (setup)
│  │     ├─ pos/                  sign-in, register, orders, unpaid
│  │     └─ api/                  health, me, session/realtime-token, webhooks/stripe
│  └─ bridge/                     Local Bridge — only after ADR-029 approval (hardware doc §12)
├─ packages/
│  ├─ config/    apps.ts (registry), urls.ts (getAppUrl, trustedOrigins), resolve-app.ts, env.ts, cookies.ts
│  ├─ domain/    money.ts, quantity.ts, cart.ts, order-status.ts, schemas/*.ts (zod), errors.ts (MAKOLA_* codes)
│  ├─ database/  server.ts, browser.ts (anon only), admin.ts (server-only), device.ts, types.gen.ts, rpc/*.ts
│  ├─ auth/      customer-session.ts, staff-session.ts, access.ts (requirePermission), same-origin.ts, safe-next.ts
│  ├─ print/     print-document schemas, ESC/POS renderer, HTML preview (used by web and bridge)
│  └─ ui/        tokens/{base,brand,storefront,pos}.css, primitives/*, pos-shell/*, storefront/*, kds/*
├─ supabase/     config.jsonc, migrations/, rollback/, seed/, tests/database/, snapshot/, templates/
├─ e2e/          Playwright tests (hosts, landing behaviour, video, visual; later sessions, ordering, permissions, KDS)
│                 reference/ holds the landing page visual baselines (see e2e/README.md)
├─ scripts/      check-independence.mjs, check-secrets.mjs
├─ docs/
├─ .env.example
├─ package.json, pnpm-workspace.yaml, tsconfig.base.json, tsconfig.json (e2e + root configs),
│  eslint.config.mjs, playwright.config.ts, vitest.config.ts
└─ CLAUDE.md
```

Package dependency rules are in ADR-002 and enforced by ESLint. In addition, `apps/bridge → print, domain, config` only, and `print → domain` only.

## 4. Hostname resolution and application routing

### 4.1 App registry (`packages/config/src/apps.ts`)

```ts
export const APPS = {
  landing: { subdomain: null,      status: "live",     audience: "public" },
  kitchen: { subdomain: "kitchen", status: "live",     audience: "customer", division: "kitchen" },
  store:   { subdomain: "store",   status: "reserved", audience: "customer", division: "store" },
  admin:   { subdomain: "admin",   status: "live",     audience: "staff" },
  pos:     { subdomain: "pos",     status: "live",     audience: "staff" },
} as const satisfies Record<string, AppDefinition>;
export type AppId = keyof typeof APPS;
```

`audience` selects the session kind (customer, staff or none) and its cookie (ADR-040). Adding `delivery.` or `suppliers.` later means adding one registry entry and one route tree. Nothing else in the codebase switches on hostnames.

### 4.2 Resolver (`resolve-app.ts`)

```ts
export function resolveApp(rawHost: string | null, env = readPublicEnv()): ResolvedApp | null {
  if (!rawHost) return null;
  const host = rawHost.trim().toLowerCase().replace(/\.$/, "");
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(host)) return null;       // reject malformed hosts
  for (const [id, app] of Object.entries(APPS)) {
    const expected = app.subdomain ? `${app.subdomain}.${env.rootDomain}` : env.rootDomain;
    if (host === expected) return { app: id as AppId, host };
  }
  return env.appEnv === "preview" ? resolvePreviewHost(host) : null;   // ADR-003, §7.5 of domain doc
}
```

The comparison is exact against values derived from configuration. In development the root domain includes the port (`localtest.me:3000`; DOMAIN §3.8).

### 4.3 Proxy flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant A as App route tree
  B->>P: GET kitchen.localtest.me:3000/menu/jollof
  P->>P: resolveApp(host) → kitchen (audience customer)
  alt unknown host
    P-->>B: 404
  else customer host and path /admin or /admin/*
    P-->>B: 308 to getAppUrl("admin", "/<division>/…")
  else path /api/*
    P->>A: pass through, not rewritten (+ header x-makola-app)
  else authenticated tree (customer: /account, /checkout, /orders · staff hosts: everything but sign-in)
    P->>P: refresh the session for this audience (mk-cust or mk-staff)
  end
  P->>A: rewrite → /kitchen/menu/jollof  (always the host's own tree, + header x-makola-app: kitchen)
  A-->>B: HTML
```

- Every path is prefixed with the host's **own** app id, so a path never crosses into another app's tree: `/kitchen` on the landing host becomes `/landing/kitchen` (404), while `admin./kitchen` becomes `/admin/kitchen`, the back office's Kitchen section. The pure routing decision is `routeRequest()` in `@makola/config`, unit-tested; `proxy.ts` only applies it.
- The proxy sets `x-makola-app` on the **rewritten request**, overwriting any value a client sent.
- Server components read the app with `getCurrentApp()`, which re-resolves from the host header for defence in depth and asserts that the two match.
- Staff hosts never read `mk-cust`. Customer hosts never read `mk-staff`.

### 4.4 Cross-app navigation
`getAppUrl(app, path?)` returns absolute URLs (`http://kitchen.localtest.me:3000/…`, `https://admin.makolamarketplace.com/…`). Cross-app links are plain `<a href>` (full navigation). `next/link` is used only within an app.

## 5. Backend architecture

### 5.1 Layers

```mermaid
flowchart TB
  UI[Server Components / Client Components]
  SA[Server Actions & Route Handlers<br/>apps/web: parse input with @makola/domain zod,<br/>requirePermission via @makola/auth]
  REPO[@makola/database rpc/*<br/>typed wrappers around api.* and views]
  DB[(Postgres: api.* functions → private.* core<br/>RLS on tables)]
  UI --> SA --> REPO --> DB
  UI -->|reads| REPO
```

- **Reads:** Server Components call typed query functions in `@makola/database`, using the caller's cookie-bound client so RLS applies. Public catalogue reads use an anon client and are cached with `"use cache"` / tag revalidation (`catalogue:<outlet>`), invalidated by catalogue mutations.
- **Writes:** Server Actions run zod validation, then `requirePermission(key, outletId)` (fast fail with a clear error), then the `api.*` RPC with the caller's client. The database checks again.
- **Device calls:** KDS and POS-terminal pages run server-side; they read the httpOnly device cookie and call device RPCs with the `x-makola-device-token` header through `@makola/database/device`. The bridge calls the same kind of RPCs directly.
- **Privileged operations** (staff invitations and password resets, storage cleanup, webhook application) use `@makola/database/admin`, the only user of the secret key.
- **Errors:** RPCs raise `MAKOLA_*` codes, `@makola/domain/errors` maps codes to typed results, and the UI maps results to copy. Unknown errors are logged with a request id and shown generically.

### 5.2 Shared ordering logic (the contract every channel follows)

| Concern | Single source |
|---|---|
| Cart shape and line identity | `@makola/domain/cart` (`CartLine = {divisionId, offeringId, variantId, modifierOptionIds, quantity (decimal string), notes}`) |
| Input validation | `@makola/domain/schemas/order.ts` (zod), mirrored by SQL checks |
| Prices, offers, allocation, tax, fees, totals | `private.price_cart` (SQL), exposed as `api.quote_cart` (ADR-032) |
| Availability, hours, cutoff, channel enablement | `private.check_sellable`, `private.outlet_is_open` (ADR-033) |
| Order creation | `api.place_order` → `private.create_order` |
| Holds and release | `private.release_due_groups` (pg_cron), payment release (ADR-026) |
| Status transitions | `private.transition_fulfillment` (staff via `api.transition_fulfillment`, KDS via `api.kds_transition`) |
| Inventory effects | `private.apply_movement` (called by the order core) |
| Print jobs | `private.route_print_jobs` (called inside the order, transition and payment transactions, ADR-030) |
| Realtime signals | `private.signal_outlets` (inside the same transactions, ADR-038) |

The online checkout, the POS register and future integrations are three callers of this contract, with different `channel`, `origin_app` and actor. The KDS and the bridge are **not** callers of `place_order`. They only read, transition and acknowledge (DATABASE_DESIGN §7.1).

### 5.3 Cart storage
- **Customer carts** (ADR-049): one global cart for the landing page, Kitchen and Store, in the HttpOnly parent-domain cookie `mk-cart`. It holds only offering, variant and modifier ids and quantities, never prices. `GET /api/cart` prices it from the live catalogue on every read, `POST /api/cart` validates each new line (same-origin only), and checkout re-prices through `api.quote_cart` / `api.place_order`. One checkout on the main site takes the whole cart (ADR-085).
- **Landing search** (UI_UX §2.10): `GET /api/search` lists everything sold online (name, description, photo, price text, link) from the public catalogue with no session, cacheable for a minute; staff hosts answer 404. The browser searches the list itself, so what people type is never sent.
- **POS cart:** in memory, with a `sessionStorage` draft per signed-in cashier. Held carts on the server come in Phase 6.

### 5.4 Realtime (ADR-038)
- **Payloads:** every signal is data-free (`{kind, outlet, v}`) and sent from inside the transaction that changed the data.
- **Staff clients** subscribe to private topics, authorized by RLS on `realtime.messages`:
  - back office and staff-mode KDS: `outlet:{division_location_id}`;
  - POS: `location:{location_id}`.

  Their short-lived access token comes from `/api/session/realtime-token`.
- **Devices** (KDS displays, the bridge) subscribe to `sig:{signal_topic}`, a per-device secret public topic.
- **On every signal,** clients debounce (at most one refetch per second) and refetch a full snapshot through the authorized path. They also poll every 15 s and resynchronise on reconnect. Signals can never create, duplicate or alter data on screen.
- **Customer tracking pages** poll every 20 s through the server. Customers have no browser Supabase session (ADR-040).

### 5.5 Background work
- **Notifications:** `notification_outbox` is drained by a Supabase Edge Function on `pg_cron` every minute. It respects `send_after`, which delays the "ready" email by 60 s (it is withdrawn on undo). Emails: order confirmation, ready for pickup, staff alerts, device and printer alerts.
- **`pg_cron` jobs** (DATABASE_DESIGN §12):
  - release held groups;
  - expire unpaid holds (Phase 3);
  - requeue expired print leases and mark mid-print expiries `unknown`;
  - expire stale print jobs;
  - restore timed availability;
  - flag offline devices;
  - purge idempotency keys;
  - nightly stock snapshot (Phase 5).

### 5.6 Local hardware and KDS
The KDS is a route tree in `apps/web` (`admin./kds` for paired screens; `admin./devices` sets them up, ADR-059, ADR-091). The Local Bridge is a separate deployable (`apps/bridge`), proposed in ADR-029. Both are specified in [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md). Neither has any path that creates orders.

## 6. Frontend architecture

- React Server Components by default. Client components only for interactive islands: cart, option dialog, POS register, KDS board, account panel, filters.
- **Per-app root layout:**
  - `landing` loads the brand fonts (Newsreader, Hanken Grotesk);
  - `kitchen` (and later `store`) loads **Figtree** with the reference storefront tokens (ADR-041);
  - `admin` and `pos` load Inter, plus Barlow Condensed for the POS logo lockup.

  All fonts are self-hosted through `next/font`.
- Design tokens come from `@makola/ui/tokens/*.css`. Components use CSS Modules (ADR-019).
- **Forms:** progressive enhancement with Server Actions and `useActionState`. Validation messages come from the shared zod schemas.
- **Accessibility:** WCAG 2.2 AA target. Focus-visible styles; 44 px minimum touch targets on POS and mobile (invisible hit-area extension where the reference design draws smaller controls); `aria-live` for cart updates; reduced-motion support.

## 7. Authentication architecture (ADR-040)

```mermaid
sequenceDiagram
  participant U as Customer (kitchen.)
  participant K as kitchen app (server)
  participant SA as Supabase Auth
  participant S as store app (server)
  U->>K: POST sign-in (Server Action, email + password)
  K->>SA: signInWithPassword (publishable key, server)
  SA-->>K: session (account_type customer)
  K-->>U: Set-Cookie mk-cust (Domain=.makolamarketplace.com, HttpOnly, Secure, Lax)
  U->>S: GET store./account (Phase 5)
  S->>S: proxy refreshes the mk-cust session; getClaims() → same customer
  S-->>U: signed in, no second sign-in
```

```mermaid
sequenceDiagram
  participant M as Staff member (admin.)
  participant A as admin app (server)
  participant SA as Supabase Auth
  M->>A: POST sign-in (username + password)
  A->>A: map username → synthetic login address (uniform response, ≥ 900 ms)
  A->>SA: signInWithPassword (server)
  SA-->>A: session (account_type staff)
  A-->>M: Set-Cookie mk-staff (host-only, HttpOnly, Secure, Lax)
  M->>A: GET /orders
  A->>A: getClaims(); requireStaff(); api.my_access() → Kitchen outlet permissions
  A-->>M: page (or 403 message screen)
```

- Customer sites (the main site, `kitchen.`, `store.`; ADR-051) share `/auth/confirm`-style routes per host for email links. Staff hosts have sign-in pages but no email flows.
- MFA (TOTP) enrolment and challenge pages exist on `admin.` and `pos.` for privileged roles.
- **One staff sign-in for every staff application (ADR-047).**
  - Signing in on `admin.` or `pos.` starts a **session family**. Staff are then sent to their default workspace or straight into their first application, Makola Admin before Makola POS (ADR-050); a compact **Switch app** button moves them between the two. `/workspaces` ("Choose an app") is only a fallback.
  - Moving to a workspace on the other staff host uses a single-use handoff secret, carried in a POST body. The target creates its own host-only session in the same family, without asking for credentials.
  - Signing out anywhere ends the family. The redirect is never an authorization: each host, route, RPC and RLS policy checks its own permissions.
  - Customer hosts only link to the staff sign-in.
  - Specification: [SECURITY_AND_PERMISSIONS.md §12](SECURITY_AND_PERMISSIONS.md#12-unified-staff-identity-and-workspaces-adr-047).
- Details and rationale: [SECURITY_AND_PERMISSIONS.md §2, §7–8](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security).

## 8. Database architecture (summary)

- Schemas `public` (tables, RLS), `api` (RPC surface), `private` (internals). See ADR-014.
- **Business structure:** locations, divisions and **outlets** (`division_locations`). Outlets carry settings, hours, prep stations, availability, stock and fulfillment (ADR-024).
- **Catalogue:** global `products`/`product_variants` plus division-scoped `division_offerings`, outlet-scoped `offering_locations`, and effective-dated `offering_prices` with an optional location override. See ADR-005/006/024.
- **Orders:** `orders` (one transaction, global `order_ref`) → `fulfillment_groups` (one per outlet; independent status, including `held`) → `order_items` (immutable snapshots with decimal quantities and allocated amounts). See ADR-007/025/026/032/035.
- **Devices, KDS screens, printers, routes, print jobs:** see ADR-027 to ADR-031.
- **Authorization:** set-based `private.my_outlets()` / `my_locations()` in RLS. Division projections for staff; whole-transaction view by rule. See ADR-036.
- Full design: [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

## 9. Deployment architecture

```mermaid
flowchart LR
  GH[GitHub repo] -->|PR| CI[GitHub Actions:<br/>typecheck · lint · vitest ·<br/>supabase start + db reset + pgTAP ·<br/>playwright · check:independence · check:secrets]
  CI -->|passed on staging| DS[Deploy workflow:<br/>db push · order emails ·<br/>config push · vercel build + deploy ·<br/>smoke test]
  CI -->|passed on main, then started by hand<br/>with a typed confirmation| DP[Deploy workflow:<br/>same steps → production]
  DS --> VS[Vercel: staging<br/>*.staging.makolamarketplace.com]
  DP --> VP[Vercel: production<br/>5 custom domains]
  CI -->|tag bridge-v*| BRR[Signed bridge MSI<br/>→ release channel<br/>(after ADR-029 approval)]
  VS --- SBS[(Supabase staging)]
  VP --- SBP[(Supabase production)]
```

- **Deploys (ADR-048, reworked by ADR-081; `.github/workflows/deploy.yml`):** the `Deploy` workflow runs for **staging** after CI passes for a push to `staging`. For **production** someone starts it by hand on `main` and types `deploy production`; it refuses unless CI passed for that exact commit. (GitHub's required reviewers and environments are not available to a private repository on the Free plan, so the gate does not use them.) Order: check that every secret and variable is set; validate the Supabase settings file; migrations (`supabase db push`, after a dry run); order emails (the `notify-outbox` function, its secrets, the two Vault secrets, then an SMTP sign-in check); hosted auth settings and email templates (`supabase config push` of the `remotes` block); app (`vercel build`, `vercel deploy --prebuilt`, to the custom environment `staging` or to production); smoke test (`/api/health` on every host with the deployed commit and Turnstile on). Vercel's Git deployments are off, so the app can never go live ahead of its migrations. Backups are Supabase's own (daily and PITR on the paid plan); no dump is written to CI, because it would copy customer data. Migrations must be backward-compatible with the deployed app **and with deployed bridges** (expand → migrate → contract; `min_bridge_version`). The step-by-step procedure is [DOMAIN_AND_ENVIRONMENT_SETUP.md §7](DOMAIN_AND_ENVIRONMENT_SETUP.md#7-deployment-guide-from-no-accounts-to-live-and-checked).
- **CI (`ci.yml`):** the app job starts a local database, runs `pnpm check` and `pnpm build`, and runs the sign-in, checkout, KDS, POS and admin Playwright projects against the production build with one worker; the database job runs pgTAP, lint, the concurrency and rate-limit checks.
- **Launch gate:** `MAKOLA_LIVE_APPS` lists the apps a deployment serves. The proxy sends every page of another app to the internal `/holding` tree and answers its APIs with 404, except `/api/health`. Production serves only the landing page until the Kitchen launch.
- **Rollback:** Vercel instant rollback for the app. Database changes go forward-fix. Rollback scripts exist for pre-launch migrations.
- **KDS screens** reload themselves when the deployed version changes (hardware doc §7.7).
- **Observability:**
  - Vercel logs plus Sentry for browser and server errors (`instrumentation.ts`, `instrumentation-client.ts`). It is loaded only when `NEXT_PUBLIC_SENTRY_DSN` is set. Every event and breadcrumb passes the scrubber in `lib/observability/sentry-options.ts`: no cookies, headers, bodies or user objects; no query strings; tokens and email addresses masked. A failure an action can only call "Something went wrong" (no `MAKOLA_*` code it knows) is reported through `lib/observability/report.ts`: one server log line with where it happened, and a Sentry event when Sentry is on; a page that fails in the browser is reported from the error screen (MAK-024). No performance tracing yet;
  - Supabase logs;
  - a per-host uptime monitor on `/api/health` (`pnpm check:uptime`, run every two hours by the `Uptime` workflow, to stay inside a Free plan's Actions minutes; the owner's external monitor checks every 5 minutes; `live`, `server`, `turnstile` and `version` in the response), and a daily DNS hygiene check (`pnpm check:dns`);
  - device and printer health on the Devices page.
- **Environments:** local (Docker Supabase), staging (Supabase staging project + `staging` branch), production.

## 10. Store, POS and growth readiness checks (architectural)

| Future need | Already supported by |
|---|---|
| Store catalogue with barcodes, packs and weighed goods | `product_variants.sku/barcode/sold_by/unit_of_measure`; decimal quantities (ADR-035); division-owned categories with `parent_id` reserved |
| Store-only and shared products | `division_offerings` + `offering_locations` |
| Store stock | `inventory_locations` per Store outlet; movements ledger |
| Store online orders | Same order core; `origin_app = store`; Store group; turn on `online_ordering_enabled` (ADR-033); shared customer session (ADR-040) |
| Mixed Kitchen + Store POS sale | Groups per outlet; allocation (ADR-032); division projections (ADR-036) |
| Store pick screen | Same KDS bound to a Store outlet (ADR-028) |
| POS payments, cash drawer, register sessions | `payments.method`; `devices` (pos_terminal); drawer kick via print jobs; new tables `register_sessions`, `cash_movements` (Phase 6) |
| Receipt and kitchen printing | Print routes and jobs (ADR-030), delivered by the Local Bridge (ADR-029) or cloud-direct printers later |
| A second location | Outlets, location-scoped prices, assignments, devices, printers and counters (ADR-024) |
| Partner integrations (delivery platforms) | `channel = integration`, `external_source/external_reference` idempotency; the KDS shows them automatically |
| Additional apps (delivery, suppliers) | App registry entry + route tree; RBAC permissions; redirect allowlist entry |
| Splitting POS or offline work into its own deployment | ADR-003 exit path (packages are already separate); offline mode is out of scope for v1 (ADR-039). The offline-first proposal (§11, ADR-044) would deploy the same app per location |

## 11. Offline-first hybrid with a Local Operations Server (ADR-044 to ADR-046; approved, built after K1)

> **Approved by the owner on 2026-12-20; software built 2026-12-25 (ADR-133: `apps/sync`, `infra/site`, site mode, migrations 0140–0146).** The hardware checks and the pilot are still open. Until the pilot passes, sections 1–10 describe the architecture, and ADR-039 applies: no offline operation is claimed. Full design: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md).

When Phase L is complete, the architecture changes as follows:

- **Two deployments of `apps/web`.**
  - **Cloud** (Vercel): landing, customer storefronts and remote management on `admin.makolamarketplace.com`.
  - **Site:** one Makola Local Operations Server (LOS) per location, serving that location's staff hosts (`pos.<site>.<ops-domain>`, `admin.<site>.<ops-domain>`) on the LAN.
  - `MAKOLA_DEPLOYMENT` (`cloud` | `site`) and the app registry decide which apps and modules each deployment serves. `getAppUrl()` still builds every hostname.
- **Two databases with single-writer ownership (ADR-045).**
  - The LOS runs the self-hosted Supabase core with the same migrations, so the order core, RLS and `api.*` functions are shared code.
  - Each record is owned by the cloud or by one site; non-owners send requests.
  - Online orders are handed over to the site for fulfillment.
- **Synchronization.** A transactional outbox uploads to `api.sync_ingest` (idempotent, acknowledged); a per-site change log is pulled with `api.sync_pull`. A new deployable, `apps/sync`, does both.
- **Local operations.** POS, KDS and operations read and write the LOS. Realtime signals and the Local Bridge are local, so ordering, the kitchen and printing continue without the internet. Online ordering for a location pauses while it is disconnected.
- **Inventory (ADR-046).** Only movements replicate. Online sales of tracked items draw on site-granted allocations.
- **Repository additions:**
  - `apps/sync`;
  - site provisioning under `infra/site/`;
  - a `sync` SQL schema.

  `apps/bridge` stays gated by ADR-029.
