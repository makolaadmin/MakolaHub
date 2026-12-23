# Architectural Decision Record

Each decision has a status:

- **Accepted**: the team proceeds on it.
- **Proposed – owner approval needed**: the work can be planned, but the owner must approve before it is built.
- **Superseded**: replaced by a later decision.

To change a decision, add a new ADR that supersedes it. Do not edit history.

| ADR | Title | Status |
|---|---|---|
| 001 | Greenfield build; reference projects are read-only | Accepted |
| 002 | pnpm workspace monorepo: one app, shared packages, no Turborepo yet | Accepted (amended by 029: `apps/bridge`, `packages/print`) |
| 003 | One Next.js deployment serves all hosts through hostname routing | Accepted (amended by 042: adds the `admin.` host) |
| 004 | One Supabase Auth project with host-only sessions per app | **Superseded by 040** (owner decision 2026-12-19) |
| 005 | Global product identity plus division offerings; no price on `products` | Accepted |
| 006 | Every product has at least one variant; the sellable unit is (offering, variant) | Accepted |
| 007 | Parent order plus per-division fulfillment groups; payments at order level | Accepted |
| 008 | One order core in Postgres; the server prices every order | Accepted |
| 009 | Customers are platform-wide and separate from auth users | Accepted |
| 010 | Hosting on Vercel and Supabase, with DNS-only Cloudflare | Accepted (confirm DNS host, Q-07) |
| 011 | Cashier ordering lives in the POS app; the Kitchen dashboard uses the POS design language | Accepted (from owner brief; amended by 028 and 042: KDS replaces the prep board; dashboard host is `admin.`; styling superseded by 043) |
| 012 | Division-scoped RBAC enforced in SQL; MFA for privileged roles | Accepted (amended by 024 and 036: outlet scope, set-based helpers) |
| 013 | POS v1 uses staff sign-in; device pairing and PIN unlock come later | Accepted (owner decision 2026-12-19; `pos_devices` replaced by 027; terminal registration proposed in 031) |
| 014 | Database schemas `public` / `api` / `private`; migrations authoritative; generated snapshot | Accepted |
| 015 | Testing: Vitest, pgTAP (`supabase test db`), Playwright | Accepted |
| 016 | Integer cents, basis points, and a timezone per location | Accepted (rounding detail amended by 032) |
| 017 | Kitchen customer storefront uses the landing-page brand system | **Superseded by 041** (owner decision 2026-12-19) |
| 018 | Landing page re-implemented in React; media assets copied and optimised | Accepted (owner decision 2026-12-19) |
| 019 | Styling: CSS custom-property tokens plus CSS Modules; no Tailwind | Accepted (token sets amended by 041 and 043) |
| 020 | Fixed order and fulfillment state machines in v1; no configurable workflows | Accepted (states amended by 026: `held`, undo) |
| 021 | Tax categories per offering; effective-dated rates per location | Accepted (rates need accountant, Q-04) |
| 022 | Inventory is a movement ledger plus maintained levels; tracking is opt-in per offering | Accepted |
| 023 | Explicit division context in the cart; never silently resolve an ambiguous price | Accepted (from owner brief) |
| 024 | Multi-location readiness: division-locations ("outlets") are the operational scope | Accepted |
| 025 | Order identification: global `order_ref`, daily `display_number` | Accepted |
| 026 | Held fulfillment groups and release time (awaiting payment, scheduled) | Accepted |
| 027 | One device identity model: pairing codes, hashed rotating tokens, RPC-only access | Accepted |
| 028 | Kitchen Display System: channel-agnostic board over fulfillment groups; read and transition only | Accepted |
| 029 | Makola Local Bridge: outbound-only Node.js service on Windows for printers and peripherals | **Proposed – owner approval and hardware spike needed** |
| 030 | Print jobs are cloud records created in the triggering transaction; transport-agnostic | Accepted (build gated by 029) |
| 031 | POS terminals are registered devices | **Proposed – owner approval needed** |
| 032 | Discount, tax and payment allocation to lines and groups | Accepted (rounding confirmed with accountant, Q-04) |
| 033 | Division operating status is separate from channel enablement per outlet | Accepted |
| 034 | No order amendments in v1; add-on orders and per-group cancellation | Accepted (owner to confirm, Q-19) |
| 035 | Decimal quantities and units of measure | Accepted |
| 036 | Set-based RLS helpers, division-scoped order projections, whole-transaction visibility rule | Accepted |
| 037 | Single-business platform, not multi-tenant SaaS | Accepted |
| 038 | Realtime: data-free signals, private staff topics, per-device secret topics, snapshot refetch | Accepted |
| 039 | Internet outage policy: cloud-dependent operation with a manual fallback; no offline ordering in v1 | Accepted; to be superseded by 044 when pilot L6 passes. Until then it stays in force |
| 040 | Customer single sign-on across customer sites; separate staff accounts on staff-only hosts | Accepted (owner decision 2026-12-19; staff sessions amended by 047) |
| 041 | Kitchen customer storefront reproduces the reference storefront style | Accepted (owner decision 2026-12-19; brand red to confirm, Q-25) |
| 042 | Dedicated staff host `admin.` for the back office and the KDS | Accepted |
| 043 | Back office reproduces the reference admin style (Makola Admin) | Accepted (owner decision 2026-12-19) |
| 044 | Offline-first hybrid: a Makola Local Operations Server at each location | Accepted (owner decision 2026-12-20: build after K1). Supersedes 039 only when pilot L6 passes |
| 045 | Single-writer data ownership and event synchronization between sites and the cloud | Accepted with 044 (amends 008, 025, 027, 030, 038) |
| 046 | Inventory across sites and the cloud: owner-site ledgers and online stock allocations | Accepted with 044 (amends 022) |
| 047 | Unified staff identity: one staff account and one sign-in across staff applications, workspaces, session families and secure handoff | Accepted (owner brief 2026-12-20; amends 040, 042, 013). Q-34 to Q-36 answered 2026-12-20. Cloud part built in M1.8; the session-minting spike passed. Navigation amended by 050 |
| 048 | Deployment pipeline (CI-driven Vercel deploys after migrations), launch gate (`MAKOLA_LIVE_APPS`), environment pinning, observability baseline | Accepted (M1.9, 2026-12-20) |
| 049 | Vivid landing page on the storefront design; product links to division product pages; one global cart in a parent-domain cookie; `localhost` redirects to the development root | Accepted (owner request, 2026-12-20) |
| 050 | Four applications (Admin, Kitchen, Store, POS); every management function is an Admin module in one grouped sidebar; a compact app switcher replaces the workspace selector and switcher | Accepted (owner brief 2026-12-20; amends 047 §3–4) |
| 051 | The Makola account pages live on the main site, which becomes a customer host sharing the customer session | Accepted (owner decision 2026-12-20; amends 040) |
| 057 | One checkout for the whole cart: one order and one payment, one fulfillment group per division, on one shared checkout page in a neutral shell | Proposed (owner request 2026-12-21; amends 049 §4) |
| 059 | Admin sidebar grouped by job with a Kitchen / Store switch; landing decided by roles, not individual grants; receiving is its own permission without MFA | Accepted (owner request 2026-12-21; amends 050 §3 and §6) |

---

## ADR-001 — Greenfield build; reference projects are read-only

**Context.** `../makolalandingpage` (a static HTML landing page) and `../makola` (an earlier Next.js + Supabase Kitchen app with a POS) hold designs the owner wants kept. The owner has explicitly chosen a greenfield project.

**Decision.** `makolaRev/` is a new, independent project. Nothing in it imports, links to, copies source code from, or depends on either reference directory at build time or run time. The reference directories are never modified. Designs are reproduced from documented specifications ([UI_UX_DESIGN_SYSTEM.md](UI_UX_DESIGN_SYSTEM.md)). Brand **media assets** (photos, video) are treated separately in ADR-018.

**Enforcement.**
- `pnpm check:independence` runs in CI. It fails if any source, config, script, style or asset-manifest file (everything outside `docs/` and Markdown files) contains a relative path that leaves the repository (`../makola`, `../makolalandingpage`). The documentation may cite reference paths for traceability; code may not. It also fails if `pnpm-workspace.yaml` or any `package.json` refers to a path outside the repo.
- The project's `CLAUDE.md` states that the reference directories are read-only.

**Alternatives.**
- Refactor the old app: rejected by the owner. Its schema is also single-tenant (see ADR-005, ADR-007).
- Vendor the landing HTML as a static file: rejected by the owner ("do not reuse its source code").

---

## ADR-002 — pnpm workspace monorepo: one app, shared packages, no Turborepo yet

> **Status note (2026-12-19):** amended by ADR-029. `apps/bridge` (Local Bridge, once approved) and `packages/print` join the workspace. Turborepo remains optional.


**Context.** We have four applications (one of them reserved) that share a catalogue, ordering rules, auth and design tokens. ADR-003 makes them one deployment, but the code boundaries between business logic, data access, configuration and UI still matter. They also keep a later split into separate deployments cheap.

**Decision.**

```
makolaRev/
├─ apps/web/                 Next.js 16 app (all four hosts)
├─ packages/config/          app registry, domains, getAppUrl, env schema       (no React)
├─ packages/domain/          money, cart, order state machines, zod schemas     (pure TS, no I/O)
├─ packages/database/        Supabase clients, generated types, typed RPC wrappers
├─ packages/auth/            session reading, permission checks, requirePermission()
├─ packages/ui/              design tokens (CSS), primitives, POS/admin shell components
├─ supabase/                 migrations, seed, pgTAP tests, config.jsonc, templates
└─ docs/
```

Dependency direction (lint-enforced; implemented with ESLint's built-in `no-restricted-imports`, one block per package in `eslint.config.mjs`, instead of `eslint-plugin-boundaries`, which would add a plugin for the same check. Relative imports between packages are also rejected):
`apps/web → ui, auth, database, domain, config`; `auth → database, config`; `database → domain, config`; `domain → (nothing)`; `ui → domain` (formatting helpers only).

pnpm workspaces handle linking and scripts. **Turborepo is not added** while there is only one deployable app. We add it when a second app exists or CI time warrants it.

**Alternatives.**
- A single Next.js app with no packages: simplest, but nothing stops business logic from leaking into React components, and splitting POS out later becomes a rewrite.
- One app per subdomain in a monorepo: see ADR-003.

**Implications.** Packages are consumed as TypeScript source through `transpilePackages`, with no build step and no publishing.

---

## ADR-003 — One Next.js deployment serves all hosts through hostname routing

> **Status note (2026-12-19):** amended by ADR-042. The deployment also serves `admin.` (staff back office and KDS).


**Context.**
- The owner requires `localhost:3000`, `kitchen.localhost:3000`, `store.localhost:3000` and `pos.localhost:3000`, all on **one port**. They prefer no hosts-file edits and no reverse proxy, and say "do not introduce multiple deployments unnecessarily".
- Kitchen, POS and Store share most of their server logic.
- Next.js 16 `proxy.ts` can rewrite requests by host. Its dev server accepts `*.localhost` natively (verified in the bundled Next 16 docs).

**Decision.** One Next.js app (`apps/web`). `proxy.ts` resolves the host against the registry in `@makola/config` and rewrites to an internal route tree:

- `src/app/landing/…`
- `src/app/kitchen/…`
- `src/app/pos/…`
- `src/app/store/…`

Direct requests to those prefixes return 404 on every host. Each tree has its own root layout, fonts, metadata, error boundaries and `robots` rules.

> **Implementation note (2026-12-19, M1.2).** "Return 404 on every host" is implemented by always rewriting under the host's own tree: `/kitchen` on the landing host becomes `/landing/kitchen`, which does not exist. A literal 404 on the prefixes would have blocked the back office's own `/kitchen` and `/store` sections on `admin.` (ADR-042). The guarantee is unchanged: one host never serves another app's pages. See DOMAIN §2.

**Alternatives considered.**

| Option | Why not (now) |
|---|---|
| Separate Next.js apps per subdomain, with a local reverse proxy (Caddy) on :3000 | Four dev servers and four deployments. Local proxy config and certificates for every developer. Duplicated auth and session plumbing. No benefit at the current scale. |
| Multi-Zones (path-based zones) | Designed for path splits on one domain, not host splits. Also adds hard navigations. |
| Path-based apps (`makolamarketplace.com/kitchen`) | Contradicts the required domain structure. |

**Implications and exit path.**
- A bad deploy affects every host. Mitigations: preview and staging deployments, Vercel instant rollback, and a smoke test per host.
- Bundles are split per route, so the landing page never ships POS code. This must be verified in M1.2 with `next build` output.
- **Exit path:** if the POS needs its own release cadence or runtime (for example, offline support), move `src/app/pos` into `apps/pos` with the same packages. The host then moves to its own Vercel project. No schema or package changes are needed. This is the main reason for ADR-002.

---

## ADR-004 — One Supabase Auth project with host-only sessions per app

> **Status note (2026-12-19): superseded by ADR-040.** The owner chose single sign-on for customers across the Kitchen and Store sites, with separate staff accounts. The text below is kept as history.


**Status: Superseded by ADR-040 (2026-12-19).** Originally proposed for owner approval (affects customer and staff experience).

**Context.** All apps share one Supabase project. A session cookie is only sent to another subdomain if it is set with `Domain=.makolamarketplace.com`.

**Decision (recommended).** Session cookies are **host-only**:

- A customer who signs in on `kitchen.` is not signed in on `store.` until they sign in there with the same account.
- A cashier's POS session is separate from any Kitchen dashboard session.

**Why.**
1. **Security isolation.** The `@supabase/ssr` session cookie is readable by JavaScript, because the browser client needs it. A parent-domain cookie would expose every session to any current or future subdomain (`suppliers.`, `delivery.`, marketing tools). It would also make an XSS bug on any host a platform-wide account takeover.
2. **POS hygiene.** Counter devices must not inherit a manager's dashboard session, and the reverse.
3. **Dev/prod parity.** Browsers handle `Domain=localhost` inconsistently, so a parent-domain design would behave differently on localhost. Host-only cookies behave the same everywhere. This meets "no redesign when moving to production".
4. **Low cost today.** The Store is not built yet. Customers will rarely use both apps in one visit before Phase 5.

**Alternative.** A parent-domain cookie (`Domain=.makolamarketplace.com; Secure; SameSite=Lax`). It gives seamless single sign-on but has the risks above. If single sign-on is wanted when the Store launches, the preferred design is a **server-side one-time-code handoff**:

1. `kitchen.` creates a short-lived (60 s), single-use code bound to the user and the target host, and stores it in `private.sso_handoffs`.
2. The browser is redirected to `store./auth/handoff?code=…`.
3. The store server redeems the code through a service-role RPC and mints that host's own session (for example with `auth.admin.generateLink` + `verifyOtp`).

No token ever appears in a URL, `localStorage` or a widened cookie. This would be a new ADR at Phase 4.

---

## ADR-005 — Global product identity plus division offerings; no price on `products`

**Context.**
- The same product can be sold by more than one division, at different prices, with separate availability, inventory, tax and fulfillment. Bottled water costs $1.50 at the Kitchen and $1.00 at the Store.
- The old app put `base_price_cents` and `sold_out` on the global product and scoped everything by `restaurant_id`. That would force duplicate products.

**Decision.**
- `products` holds **identity only**: name, slug, description, brand, product kind, archive state. **There is no price column, and none may be added.** A pgTAP test asserts that no `*price*` or `*cents*` column exists on `products`.
- `division_offerings` (one row per product per division) holds: listing status, availability toggle, channels (online/POS), tax category, inventory location, fulfillment division, display-name override and sort order.
- `offering_prices` holds effective-dated prices per (offering, variant).
- Kitchen-only data lives in Kitchen tables keyed by the offering (`kitchen_offering_settings`, later `recipes`).

Full design: [DATABASE_DESIGN.md §4](DATABASE_DESIGN.md#4-product-catalogue).

**Implications.** Every price, availability and inventory question needs a division. That is deliberate (ADR-023).

---

## ADR-006 — Every product has at least one variant; the sellable unit is (offering, variant)

**Decision.**
- `product_variants` always has at least one row per product. A default variant is created with the product.
- Prices, inventory and order items reference the **variant**, so a product with no visible options and a product with five sizes follow the same code path.
- Kitchen dish sizes (Small/Large) are variants. Add-ons and choices (protein, spice, extras) are **modifiers**.
- A cart line is identified by `(offering_id, variant_id, modifier selection, notes)`.

**Why.** The old app modelled sizes as a special "size" modifier group with per-product option prices, and the pricing code was full of special cases. Variants are the standard retail model (SKU and barcode per variant), which the Store needs anyway.

---

## ADR-007 — Parent order plus per-division fulfillment groups; payments at order level

**Context.** A POS purchase can mix Kitchen meals and Store groceries. The customer pays once and gets one receipt. The Kitchen must see and work only its own items, and the Store only its own.

**Decision.**
- `orders`: one customer transaction. It holds customer, channel, totals, payment status, and a single order number.
- `fulfillment_groups`: one row per (order, fulfilling division). It holds fulfillment method (pickup / delivery / handed over at counter), fulfillment status and its own timestamps.
- `order_items` belong to exactly one fulfillment group and snapshot the division, offering, variant, price and tax.
- `payments` belong to the order. Payment status is never a fulfillment status.
- The order's overall status is **derived** from its groups (see [DATABASE_DESIGN.md §7](DATABASE_DESIGN.md#7-order-lifecycle)).

An online Kitchen order has one Kitchen group. A Store online order has one Store group. A POS order has one or two.

**Alternatives.** Separate orders per division linked by a "basket" id: this produces two receipts and two payments, and refunds become complicated. Rejected: "Do not create separate customer purchases merely because items belong to different divisions."

---

## ADR-008 — One order core in Postgres; the server prices every order

**Decision.**
- The only way to create an order is `api.place_order(payload, idempotency_key)`, a `SECURITY DEFINER` function that delegates to `private.create_order`.
- The browser sends identifiers and choices only: offering, variant, modifier option ids, quantity, notes, fulfillment and contact details. It **never** sends prices. It may send `expected_total_cents`; if this differs from the server's total, nothing is created and the error `MAKOLA_PRICE_CHANGED` returns the new total.
- The same function serves online Kitchen, online Store and POS. Channel rules are data (`channel_rules` per channel) plus a few explicit checks, not scattered branches.
- `api.quote_cart(payload)` uses the **same** private pricing function with no side effects. The cart, checkout review and POS totals panel call it, so totals shown to users come from the authoritative code.
- TypeScript computes only optimistic line display (unit price × quantity, from the offering's current price) while a quote is in flight. There is no second implementation of discounts, tax or fees. This removes the old app's duplicated `lib/pricing.ts`.
- Idempotency: `private.order_requests(actor_key, idempotency_key)` with an advisory transaction lock. A repeat with the same key and the same payload hash returns the original order. The same key with a different payload is an error.

**Why the database, not TypeScript server code?**
- Atomic row locks for availability and inventory.
- One place enforced for every client, including future integrations that call RPCs directly.
- RLS-consistent.
- The old app proved this pattern works.

**Mitigating the old app's pain** (huge functions redefined across many migrations): see ADR-014. Pricing is split into small functions (`price_line`, `apply_offers`, `compute_tax`, `compute_fees`). Each has pgTAP tests.

---

## ADR-009 — Customers are platform-wide and separate from auth users

**Decision.**
- `customers` is one table for the whole platform. A Kitchen customer and a Store customer are the same person.
- `customers.auth_user_id` is nullable and unique. POS-created and guest customers have no login, and an account can claim them later after verifying the email or phone.
- `profiles` (1:1 with `auth.users`) holds display data for any signed-in user. `staff_members` holds staff-only data.
- Addresses live in `customer_addresses`. Orders snapshot the address used.

---

## ADR-010 — Hosting on Vercel and Supabase, with DNS-only Cloudflare

**Decision.**
- Vercel Pro project `makola-platform`: root `apps/web`, Node 24, region `iad1`.
- Supabase Pro in `us-east-1`, so the database is next to the functions.
- New Supabase projects for staging and production. The reference app's projects are not reused.
- DNS: wherever `makolamarketplace.com` is currently hosted. Cloudflare in **DNS-only** mode (grey cloud) is recommended, matching the reference app's hosting plan; proxied mode would put a second TLS layer and cache in front of Vercel.
- Email: transactional email through a dedicated SMTP provider (Resend, matching the earlier plan), configured as Supabase custom SMTP.

**Open:** who controls the `makolamarketplace.com` DNS zone today (Q-07).

---

## ADR-011 — Cashier ordering lives in the POS app; the Kitchen dashboard uses the POS design language

> **Status note (2026-12-19):** amended by ADR-028 (the KDS replaces the prep board) and ADR-042 (the Kitchen dashboard lives at `admin.makolamarketplace.com/kitchen`, not `kitchen./admin`). The back office's visual style is superseded by ADR-043 (reference admin style); the POS keeps the Flat POS design.


**Context.** The owner's clarification says the POS is a central, division-neutral application. Cashier-assisted ordering is the POS's first module, not a Kitchen feature.

**Decision.**
- `pos.` hosts the register: unified catalogue, division filter, cross-division cart, customer selection, order submission and order history.
- `kitchen./admin` hosts Kitchen management: products, categories, modifiers, orders, preparation board, customers, staff, reports and settings. It is styled with the POS design system (the flat slate/ivory language in [UI_UX_DESIGN_SYSTEM.md §3](UI_UX_DESIGN_SYSTEM.md)).
- The customer storefront at `kitchen.` uses the customer brand system (ADR-017).
- The order core is shared (ADR-008). "Customer places order" and "cashier submits order" are two callers of the same function, distinguished by the server-verified actor and channel.

---

## ADR-012 — Division-scoped RBAC enforced in SQL; MFA for privileged roles

> **Status note (2026-12-19):** amended by ADR-024 and ADR-036. Assignments also carry a location scope. Checks are evaluated against outlets with set-based helpers. MFA requirements come only from `permissions.requires_mfa`; there is no `finance.*` permission family.


**Decision.**
- Tables: `permissions` (catalogue), `roles` (system and custom), `role_permissions`, `staff_role_assignments(staff_member_id, role_id, division_id NULL)`. A NULL division means the assignment applies to all divisions; only platform roles may use NULL.
- One SQL function, `private.has_permission(permission_key, division_id)`, is used by RLS policies, by `api.*` functions and, through `api.my_access()`, by the UI.
- Roles `platform_admin`, `division_manager` and anyone holding a `*.manage` / `staff.*` / `finance.*` permission count only in sessions with `aal = 'aal2'` (TOTP MFA). This check lives inside `has_permission`, so direct API calls get it too.
- UI gating is for convenience only. Every Server Action calls `requirePermission()` from `@makola/auth`, and the database checks again.

Details: [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md).

---

## ADR-013 — POS v1 uses staff sign-in; device pairing and PIN unlock come later

> **Status note (2026-12-19): accepted by the owner** ("it should use username and password"). `pos_devices` is replaced by the general `devices` table (ADR-027). Registering POS terminals as devices from P1 is proposed separately in ADR-031.


**Status: Accepted (owner decision 2026-12-19).** Originally proposed for owner approval.

**Context.** The reference POS uses owner-paired devices, 12-hour shifts and 6-digit PIN unlock. That is strong, but it was a large body of work (devices, codes, shifts, unlocks, held carts, throttling). The owner asked for cashier ordering early, with advanced POS features later.

**Decision (recommended).**
- **POS v1 (Phase 2):** cashiers sign in on `pos.` with username + password. Sessions are capped at 12 hours, with a 10-minute idle lock that requires the password again. Every cashier action is authorized by permission (`pos.order.create`) and by division access.
- **POS v2 (Phase 6):** device pairing (hashed device tokens), PIN unlock on paired devices, cashier switching, held carts, register sessions and the cash drawer.
- The v1 schema already includes `pos_devices` and `orders.pos_device_id` (nullable) so v2 needs no order schema change.

**Trade-off.** v1 is less convenient for fast cashier switching, and a password on a shared tablet is weaker than device + PIN. Mitigations: idle lock, session cap, and rate-limited sign-in. If the owner needs device-bound security from day one, move M6.1 (pairing and PIN) into Phase 2, which adds roughly 1–2 weeks.

---

## ADR-014 — Database schemas `public` / `api` / `private`; migrations authoritative; generated snapshot

**Decision.**
- `public`: tables. RLS is enabled on **every** table, with SELECT policies only where reads are needed. No direct INSERT/UPDATE/DELETE grants on order, payment or inventory tables.
- `api`: the RPC surface exposed through PostgREST (`api.place_order`, `api.quote_cart`, `api.save_product`, …). This is the only schema whose functions get `EXECUTE` granted to `authenticated` / `anon`.
- `private`: helpers, internal tables (idempotency keys, counters, token hashes). Not exposed by the Data API.
- Every function sets `search_path = ''` and uses fully qualified names. `EXECUTE` is revoked from `public` by default privileges.
- `supabase/migrations/*.sql` are the **only** way schema changes reach any environment. An applied migration is never edited.
- After each migration, `pnpm db:snapshot` writes `supabase/snapshot/schema.sql` (`supabase db dump --local --schema public,api,private`). CI fails if the snapshot is stale. Reviewers read the snapshot to see the **current** definition of any function. This fixes the reference app's "find the latest CREATE OR REPLACE" problem.
- Each migration has a rollback script in `supabase/rollback/` until production launch. After launch, prefer forward-fix migrations, keeping rollbacks for risky changes.
- `pnpm db:types` writes generated types to a temporary file and moves it into place only on success. The old app's `>` redirect could truncate the types file on failure.

---

## ADR-015 — Testing: Vitest, pgTAP (`supabase test db`), Playwright

**Decision.**
- `packages/*`: Vitest unit tests (domain rules, URL helpers, host resolver, env validation).
- Database: pgTAP tests in `supabase/tests/database/*.test.sql`, run by `supabase test db` against the real local Supabase stack (real `auth` schema, roles, RLS). These cover RLS per role, pricing, the order state machine, idempotency and immutability triggers.
- E2E: Playwright against `pnpm dev` on the real subdomains (Chromium resolves `*.localhost`).
- Concurrency tests (double submit, inventory races) use a small Node script with parallel connections against the local stack.

**Alternative.** The reference app's PGlite harness is fast and needs no Docker, but it stubs the `auth` schema and roles and has only one connection. Docker is available on the dev machine, so we prefer the real stack. PGlite remains an option for very fast inner-loop tests of pure SQL functions.

---

## ADR-016 — Integer cents, basis points, and a timezone per location

> **Status note (2026-12-19):** the rounding rule is refined by ADR-032. Tax is computed per (fulfillment group, tax category) and allocated to lines by largest remainder.


**Decision.**
- Money is `bigint` cents (`*_cents`), with a currency code column where amounts are stored (`USD` today).
- Rates are basis points (`*_bps`).
- Rounding: tax is computed per fulfillment group on the taxable base and rounded half-up to the cent. The rule lives in one SQL function and is confirmed with the accountant (Q-04).
- Timestamps are `timestamptz`. Business-day logic (hours, order-number reset, reports) uses `locations.timezone` (`America/Chicago`), not the server timezone.
- Phone numbers are stored in E.164. Display formatting happens in the UI.

---

## ADR-017 — Kitchen customer storefront uses the landing-page brand system

> **Status note (2026-12-19): superseded by ADR-041.** The owner chose the reference app's storefront style for the Kitchen customer site. The text below is kept as history.


**Status: Superseded by ADR-041 (2026-12-19).** Originally proposed for owner approval.

**Context.**
- The landing page uses a forest / paper / brick / brass palette with Newsreader and Hanken Grotesk.
- The reference app's storefront used a DoorDash-style red (`#eb1700`) on white with Figtree.
- The reference POS uses slate and ivory with a `#b3261e` action red and Inter.
- The owner wants the POS design for the internal Kitchen interface, and wants the customer experience to "share the Makola visual identity".

**Decision (recommended).** The customer-facing Kitchen storefront (`kitchen.`, and later `store.`) uses the **landing page's brand tokens** for colour, type, logo lockup and tone. A customer who clicks "Our Restaurant" on `makolamarketplace.com` should land somewhere that clearly feels like the same brand. It reuses the **POS's interaction patterns**: category rail, product tiles, option dialog, cart panel. Internal screens (`kitchen./admin`, `pos.`) use the POS design system unchanged.

**Alternatives.**
- Storefront in the reference app's red DoorDash style: inconsistent with the landing page the owner wants preserved.
- Storefront in the POS slate style: too utilitarian for customers.

**Owner question:** is "Makola Kitchen" a sub-brand with its own red logo (the reference app's flame and red wordmark), or does everything use the landing page's "M" mark and forest green? See Q-05.

---

## ADR-018 — Landing page re-implemented in React; media assets copied and optimised

> **Status note (2026-12-19): accepted by the owner** ("do all"). Content and product-card labels are reproduced as they are (defect 2: reproduce). The hero video was copied byte-for-byte to `apps/web/public/landing/test.mov` (SHA-256 `11a854d4…5174`), so the path the page requests exists on case-sensitive hosting (defect 1: fixed). The file is HEVC (`hvc1`) with AAC audio. Firefox and Chrome without hardware HEVC decoding cannot play it, so the H.264 MP4 + WebM transcode below is still required at M1.6. Defect 3 uses the defaults.


**Status: Accepted (owner decision 2026-12-19).** Originally proposed with the three content points below; the owner accepted the defaults.

**Decision.**
- The landing page is rebuilt as React Server Components plus one small client island, in `src/app/landing`. Its CSS is rewritten as CSS Modules using exactly the documented values ([UI_UX_DESIGN_SYSTEM.md §2](UI_UX_DESIGN_SYSTEM.md)). The visual output must match: verified by Playwright screenshot comparison at 1440, 1000, 768 and 390 px against screenshots of the reference page taken at M1.6.
- **Media assets** (14 photos and the hero video) are brand content, not source code. They are copied into `apps/web/public/landing/` and optimised for web delivery, with no visual change:
  - JPEGs (up to 4 MB) become AVIF/WebP through `next/image` at the same crop.
  - `test.MOV` (9.6 MB QuickTime, declared as `video/mp4`) is transcoded to H.264 MP4 and WebM.
  - The originals are not modified.
- Copy and product cards go into one typed content module (`landing/content.ts`), not scattered through components.

> **Implementation note (2026-12-19, M1.6).** The assets live in `apps/web/public/media/landing/` (served at `/media/landing/…`). A public folder named `landing` would have collided with the landing route tree's internal prefix. There are 13 photos, not 14. The hero video is served as H.264 MP4 and VP9 WebM, each in 1080p and a 720p version for screens up to 1000px, with the reference's CSS blur, brightness and saturation baked into the files (2026-12-20: a CSS blur on playing video made scrolling stutter), with the owner's `test.mov` (lowercase name, byte-for-byte copy) as the last fallback. The first frame is a 66 KB WebP poster image behind the video. It is the first paint, and it stays if the video cannot play. The video loads only after the page has loaded. Details: UI_UX §2.6.

**Reference defects that a faithful copy would reproduce** (owner decision for each, defaults shown):

1. `<source src="assets/test.mov" type="video/mp4">`, but the file is `test.MOV`. Linux hosting is case-sensitive, so the video would 404 in production. **Default: fix** (it is invisible to users when working).
2. Product cards are inconsistent (e.g. "Jollof Rice" labelled "African pantry" over a pantry photo; four cards say "Goya Plantain Chips"; one card's category "Plantain Chips" has no filter). **Default: reproduce as-is** until the owner supplies corrected content.
3. The basket button only increments a counter ("Checkout is not connected yet"), and "Our Restaurant" links to `#categories`. **Default:** keep the visuals; point "Our Restaurant" to `getAppUrl("kitchen")`; keep "Groceries" on-page until the Store exists; keep the demo basket behaviour. (Q-06)

---

## ADR-019 — Styling: CSS custom-property tokens plus CSS Modules; no Tailwind

> **Status note (2026-12-19):** the token sets are now `base.css`, `brand.css` (landing), `storefront.css` (ADR-041), `admin.css` (back office, ADR-043) and `pos.css` (POS and KDS, light and dark). CSS Modules and no Tailwind are unchanged.

**Decision.**
- Design tokens are CSS custom properties in `packages/ui/src/tokens/*.css`, in three sets: `brand.css` (landing and storefront), `pos.css` (POS and admin, light and dark) and `base.css`.
- Components use CSS Modules.
- No Tailwind and no CSS-in-JS runtime.

**Why.**
- Both reference designs are hand-written CSS with precise values. Reproducing them is a straight translation, with no mapping onto a utility scale.
- One fewer dependency.
- Tokens stay the single source of colour.

The reference app installed Tailwind but used only its preflight reset. A ~40-line modern reset in `base.css` replaces it.

---

## ADR-020 — Fixed order and fulfillment state machines in v1; no configurable workflows

> **Status note (2026-12-19):** amended by ADR-026. The fixed machine gains `held` (awaiting payment / scheduled) and a time-limited `ready → preparing` undo.


**Context.** The reference app built owner-configurable workflow stages with phases, permissions per stage and KDS layouts. It worked, but it was a large source of complexity: validation triggers, a workflow editor, migration churn.

**Decision.**
- v1 has fixed, documented state machines ([DATABASE_DESIGN.md §7](DATABASE_DESIGN.md#7-order-lifecycle)), enforced by one transition function and a transition table (`private.fulfillment_transitions`).
- Display labels can be customised per division later without changing states.
- Configurable workflows become a new ADR only if the business shows a need.

---

## ADR-021 — Tax categories per offering; effective-dated rates per location

**Context.** Houston's combined rate is 8.25%. Texas generally exempts unprepared grocery food from sales tax, while prepared food and many non-food items are taxable. A single flat rate (as in the reference app) would mis-tax Store groceries.

**Decision.**
- `tax_categories` (e.g. `prepared_food`, `grocery_exempt`, `general_merchandise`, `non_taxable`).
- `tax_rates(location_id, tax_category_id, rate_bps, effective range)`.
- `division_offerings.tax_category_id` (required).
- Order items snapshot `tax_category_code`, `tax_rate_bps`, `tax_cents`.

**Rates and category assignments must be confirmed by the owner's accountant before launch (Q-04).** The seed marks them as placeholders.

---

## ADR-022 — Inventory is a movement ledger plus maintained levels; tracking is opt-in per offering

**Decision.**
- `inventory_locations` belong to a division at a physical location (e.g. "Kitchen walk-in", "Store shelf").
- `inventory_movements` is an append-only ledger (receipt, sale, return, adjustment, transfer, waste).
- `inventory_levels(inventory_location_id, variant_id)` is maintained in the same transaction by the movement-insert function.
- `division_offerings.inventory_mode` is `untracked` (default for Kitchen dishes), `tracked` (block the sale when stock is insufficient) or `tracked_allow_negative`.
- An order's sale movements are written by the order core when the order is placed.
- Recipes and ingredient deduction for Kitchen dishes are Phase 3+ and use the same ledger.

The Kitchen launch can run entirely `untracked` with manual availability toggles. The tables exist from Phase 1 so the Store needs no redesign.

---

## ADR-023 — Explicit division context in the cart; never silently resolve an ambiguous price

**Decision.**
- Every cart line carries `division_id` and `offering_id` in addition to `product_id` and `variant_id`.
- On `kitchen.` and `store.`, the division is fixed by the app (server-derived from the host), so there is no ambiguity.
- On `pos.`, the catalogue shows one tile **per offering**: "Bottled Water · Kitchen · $1.50" and "Bottled Water · Store · $1.00". Alternatively, the cashier selects a division filter first. If a product is tapped while the "All divisions" view is active and the product has more than one offering, a chooser dialog appears. The POS never picks one.
- The same product from two divisions is two cart lines, which go into two fulfillment groups.
- `api.place_order` re-validates that each `(offering, variant)` exists, belongs to the stated division, is active and available on the order's channel, and has a current price.

---

## ADR-024 — Multi-location readiness: division-locations ("outlets") are the operational scope

**Context.** The v1 schema tied each division to one location. Settings, hours, availability, inventory location and staff scope were all keyed by division. A second site would have forced reshaping core tables (review F-22, F-41).

**Decision.**
- A `division_locations` row (an **outlet**) represents one division operating at one location. Outlet-level data: settings, hours, prep stations, listing (`offering_locations`), availability (`outlet_availability` since ADR-076), stock source, KDS screens, and fulfillment groups (`fulfillment_groups.division_location_id`).
- Offerings, categories, modifiers and default prices stay **division-wide**. `offering_prices.location_id` allows an optional per-location override; resolution is "override, otherwise default".
- `orders.location_id`; devices, printers and routes belong to a location; `staff_role_assignments.location_id` (NULL = all).
- Today there is one location and two outlets. No UI for several locations is built until needed (Q-21).

**Alternatives.** Retrofit locations later: rejected, because it would touch every operational table and policy. Location as a full tenant: rejected (ADR-037).

---

## ADR-025 — Order identification: global `order_ref`, daily `display_number`

**Context.** v1 declared `order_number` unique while also resetting it daily (review F-01).

**Decision.**
- `order_ref = {location.order_prefix}-{yyMMdd}-{daily_number}` (for example `MK-261219-1042`), globally unique. It is used in emails, receipts, support and lookups.
- `daily_number` comes from a counter per (location, business date) in the location's timezone, starting at `locations.first_daily_number` (1001). `UNIQUE(location_id, business_date, daily_number)`.
  *Amended by ADR-045 and ADR-076 (migration 0046):* the counter is per (location, business date, origin); site orders are numbered 1001–4999 and cloud orders 5001–8999, so two disconnected writers never issue the same number. `first_daily_number` is gone.
- `display_number` (`1042`) is the short number for calling out and for the KDS. It is not unique. Group labels are `1042-K` / `1042-S`.

---

## ADR-026 — Held fulfillment groups and release time

**Context.** Card-paid online orders must reach the Kitchen only after payment succeeds (FR-C-21). Scheduled orders should not occupy the KDS hours early (review F-10).

**Decision.**
- A new initial status `held`, with `hold_reason` (`awaiting_payment` | `scheduled`) and `release_at`.
- Release:
  - on payment success (webhook);
  - at `release_at` by a `pg_cron` job (`scheduled_for − lead time`);
  - by staff ("Start now").
- Release applies auto-accept and fires `on_release` print routes. Held groups appear on the KDS only in an optional read-only "Upcoming" lane.
- Also added: a `ready → preparing` undo within 5 minutes, and a 60-second delay on the "ready" email that is withdrawn on undo.

---

## ADR-027 — One device identity model

**Context.** KDS screens, the Local Bridge and POS terminals all need non-human identities. Shared staff logins on screens are insecure. Supabase Auth users per device would carry unnecessary general access (review F-06).

**Decision.**
- `devices(kind: local_bridge | kds_display | pos_terminal | customer_display, location, outlet?, capabilities[], status, token hashes, signal_topic, health fields)`.
- **Pairing:**
  - a manager with `devices.manage` (MFA) creates the device and gets an 8-character code, valid 10 minutes, single use, at most 5 attempts;
  - the device exchanges the code for a 256-bit token, shown once and stored only as a SHA-256 hash.
- **Use:**
  - the token is sent in the `x-makola-device-token` header to `api.device_*`, `api.kds_*` and `api.bridge_*` functions only. They check status, capability and location/outlet scope;
  - devices never get table access, a Supabase session or any secret key.
- **Lifecycle:** rotation every 30 days with a 24-hour grace period; immediate revocation; health through heartbeats. Everything is audited.
- Details: [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-device-registration-and-authentication).

---

## ADR-028 — Kitchen Display System

**Context.** The owner requires a real-time KDS for Kitchen orders from every source. It must work alongside online ordering and the POS, recover from disconnections, never duplicate orders, and support more screens later.

**Decision.**
- **Scope:** the KDS is an operational view over **fulfillment groups** of one outlet. It selects by outlet and status, never by channel; the channel is a badge and a filter.
- **No creation path:** it can only read, transition (through the same `private.transition_fulfillment` as staff, with `expected_version`) and request reprints. It cannot create, edit or cancel orders, record payments or edit the catalogue.
- **Two access modes, one implementation:**
  - a paired display at `admin.makolamarketplace.com/kds` (device token in an httpOnly cookie);
  - staff mode at `admin.makolamarketplace.com/kitchen/kds`. *(Retired by ADR-059: Admin only sets screens up.)*
- **Synchronisation:**
  - data-free realtime signals plus 15-second polling trigger **full snapshot refetches**, keyed by group id;
  - actions are disabled while offline and never queued;
  - full resynchronisation on reconnect.
- **Several screens per outlet,** with station filters. Status stays per group in v1. Per-station bumping (`prep_tickets`) is a future ADR.
- It replaces the "prep board" of ADR-011 and FR-S-04.

---

## ADR-029 — Makola Local Bridge

**Status: Proposed – owner approval and hardware spike needed** (Q-15, Q-16, Q-24).

**Context.**
- Unattended printing (kitchen tickets, receipts) and future peripherals (cash drawer, scales, label printers) need software at the location.
- It must not depend on an open browser and must not expose anything to the internet.

**Decision (recommended).**
- **Service:** a Windows service written in Node.js LTS + TypeScript (`apps/bridge`), packaged as an esbuild bundle with `node.exe`, wrapped by WinSW, installed by a signed MSI.
- **Connectivity:** outbound HTTPS/WSS only, to Supabase RPC and Realtime, authenticated with the publishable key plus a device token (ADR-027).
- **Printers:**
  - network printers by raw TCP 9100 (ESC/POS, with real-time status where supported);
  - USB printers through the Windows spooler (RAW) via FFI (koffi).
- **Reliability:**
  - a lease-based claim protocol;
  - a local SQLite journal (`node:sqlite`, with better-sqlite3 as fallback) that prevents reprinting after a lost acknowledgement;
  - an `unknown` status for ambiguous outcomes.
- **Credential storage:** the token is stored with DPAPI and an NTFS ACL.
- **Status page:** bound to loopback only.
- **Shared rendering:** the print-document schema and the ESC/POS and HTML renderers live in `packages/print`, shared with the web app.
- **Fallback:** if the spike shows Node friction with USB spooling or DPAPI, implement the same interfaces in .NET 10 LTS.
- Full design: [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md).

**Alternatives.**
- Electron or Tauri: needs a user session.
- Browser printing (WebUSB, kiosk printing): needs an open browser.
- QZ Tray: browser-driven.
- PrintNode SaaS: a third party sees ticket data. Acceptable as a K1 stopgap only.
- Cloud-direct printers (Star CloudPRNT, Epson Server Direct Print): complementary future adapters, not a replacement, because they exclude USB printers and other peripherals.

**Rule:** no bridge code before approval and a passing spike ([LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §15](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#15-hardware-spike-and-approval-checklist)).

---

## ADR-030 — Print jobs are cloud records created in the triggering transaction; transport-agnostic

**Decision.**
- **Routes:** `print_routes` match on document type, trigger, division, prep station, channel, fulfillment method and POS terminal. Every matching route fires.
- **Transactional creation:** `private.route_print_jobs(event)` runs **inside** the order, transition or payment transaction. Each job carries an immutable, versioned print-document snapshot and a unique `dedupe_key`. A job therefore exists exactly when its triggering change committed, and never twice.
- **Manual jobs and reprints** are separate, permission-checked, labelled and audited.
- **Delivery** is a property of the printer (`bridge` now; `cloudprnt` / `epson_sdp` later). Routing, deduplication, status and reprints are identical for every transport.
- **Independent status:** print status is derived from jobs and never stored on orders or groups. It stays independent of fulfillment and payment.
- The order core calls a no-op `route_print_jobs` stub from migration 8, so printing ships later without changing the order core.

---

## ADR-031 — POS terminals are registered devices

**Status: Accepted (2026-12-21).** The owner chose "Paired devices only": any computer, laptop or tablet can be paired, and the location setting can switch the requirement off. As built in ADR-058.

**Context.** Receipts must print at the counter where the sale happened, and audit should record where a POS action took place. With password sign-in alone, the POS can be used from any internet-connected device (review F-35).

**Decision (recommended).**
- Each POS tablet is paired once as a `pos_terminal` device. Its token sits in an httpOnly cookie on `pos.`.
- `api.place_order` (channels pos and phone) and `api.record_counter_payment` require a valid terminal when `locations.require_registered_pos_terminal` is true (the default).
- Orders and payments record `pos_device_id` and `collected_on_device_id`.
- Staff still sign in with username and password (ADR-013). PIN unlock and cashier switching stay in Phase 6.

**Trade-off.** One extra pairing step per tablet; in return, POS use is limited to the store's tablets. If the owner declines, set the flag to false. Receipt routing then falls back to one counter printer per location.

---

## ADR-032 — Discount, tax and payment allocation

**Decision.**
1. Item offers per line (the better of sale price or automatic promotion).
2. Order-level discounts allocated to eligible lines in proportion to the discounted line subtotal, by the largest-remainder method.
3. Tax computed per (fulfillment group, tax category), rounded half-up, then allocated back to lines by largest remainder (rounding to be confirmed, Q-04).
4. Fees and tips belong to the group that incurs or earns them.
5. Payments map to group totals until split tender (Phase 6), when `payment_allocations` records splits.
6. Refunds reference items (`refund_items`).

Line, group and order amounts always reconcile exactly. This gives correct per-division revenue, tax and refunds for mixed orders.

---

## ADR-033 — Division operating status is separate from channel enablement

**Decision.**
- `divisions.is_active` means the division operates. Per outlet, `online_ordering_enabled` and `pos_enabled` say where it sells. `allowed_pos_methods` limits the POS fulfillment methods per outlet.
- **The Store at P1:** active, POS-enabled only if the owner wants counter sales of Store items before Phase 5 (Q-14), counter handover only, online ordering off.
- **The Store at Phase 5:** online ordering on, pickup added.

---

## ADR-034 — No order amendments in v1; add-on orders and per-group cancellation

**Decision.**
- Placed orders are never edited.
- **To add items:** an add-on order with `related_order_id`. It appears as its own KDS ticket marked "Add-on to 1042".
- **To remove items:** cancel the group (before acceptance, or by a manager after), or refund items after payment.
- **Pickup time and contact phone** are audited mutable fields before `ready`.

**Why.** Editing orders in preparation causes kitchen confusion, broken snapshots and complex reprint logic. Add-ons keep history exact.

**As built (ADR-080, 2026-12-22; Q-19 answered):** add-ons are made only at the till, for an order the kitchen has not finished, and link to the first order of the chain. Online customers place a new order.

---

## ADR-035 — Decimal quantities and units of measure

**Decision.**
- Variants carry `sold_by` (`unit` | `weight` | `volume`), `unit_of_measure` and `quantity_step`.
- `order_items.quantity`, inventory and refunds use `numeric(12,3)`. Quantities must be whole numbers when the unit is `each`.
- Prices of weighted variants are per unit of measure. Weighted lines are POS-only until scale integration (Phase 5).

**Why.** The Store sells meat, fish and produce by weight. Integer quantities would have forced reshaping `order_items`.

---

## ADR-036 — Set-based RLS, division projections and whole-transaction visibility

**Decision.**
- **Set-based helpers:** `private.my_outlets(permission)` and `private.my_locations(permission)` return the caller's scope as arrays. They apply MFA and the staff session age cap. Policies compare `division_location_id = any((select private.my_outlets('…')))`, evaluated once per statement. `has_permission(key, outlet)` remains for single checks inside functions.
- **Division staff** read groups and items of their outlets, and order headers through `api.division_orders`, which returns allocated amounts and never other divisions' items or totals.
- **Whole-transaction visibility** (all groups, totals, payments) is granted to:
  - the customer;
  - holders of `orders.view.all` for the order's location (`pos_supervisor`, `platform_admin`);
  - cashiers holding `pos.access` and `orders.view` for **every** outlet in the order;
  - the staff member who took the order.

---

## ADR-037 — Single-business platform

**Decision.** The platform serves Makola Marketplace and its future locations only. There are no tenant ids, tenant isolation or per-tenant configuration. Multi-tenant SaaS is an explicit non-goal. If it ever becomes a goal, it is a new ADR with a migration plan.

---

## ADR-038 — Realtime model

**Decision.**
- **Payloads:** all realtime payloads are data-free signals (`{kind, outlet, v}`). Clients refetch through authorized paths.
- **Topics:**
  - staff clients use private topics `outlet:{division_location_id}` and `location:{location_id}`, authorized by RLS on `realtime.messages`;
  - devices use public topics `sig:{signal_topic}`, a 128-bit secret per device, rotated with the token and on revocation.
- **Client behaviour:** clients replace their state with snapshots keyed by id; debounce refetches to at most one per second; poll every 15 seconds; resynchronise on reconnect.
- **Emission:** signals are emitted inside the transaction (`realtime.send`).
- **Settings:** Supabase Realtime keeps public channels enabled for devices; staff topics are never public.

---

## ADR-039 — Internet outage policy

**Decision.**
- **Cloud dependency:** v1 is cloud-dependent. During an outage at the location:
  - the POS keeps its cart but cannot submit;
  - KDS screens show the last snapshot with actions disabled;
  - the bridge finishes already-claimed jobs.
- **No offline claims:** no document, UI or sales material may claim offline ordering or synchronisation.
- **Manual fallback:** a written fallback (paper pads, standalone card terminal, re-entry after recovery) is part of launch readiness (gate G-10). An LTE/5G failover connection is recommended (Q-20).
- **Future offline mode:** genuine offline operation is a separate future project (ADR-003 exit path, M6.7). It is evaluated only if outages prove frequent.

---

## ADR-040 — Customer single sign-on across customer sites; separate staff accounts on staff-only hosts

**Status: Accepted (owner decision 2026-12-19).** Supersedes ADR-004. Amended by ADR-051: the main site is a customer host too, and holds the Makola account pages.

**Context.**
- The owner wants one customer sign-in for the Kitchen and Store sites, and separate, secure staff and admin accounts.
- The `@supabase/ssr` default cookie is readable by JavaScript, which made a parent-domain cookie risky in ADR-004.

**Decision.**

1. **One Supabase Auth project.** Accounts carry `app_metadata.account_type` = `customer` | `staff`, set only by the server (admin API). Users cannot change it.
2. **Customer session (shared by `kitchen.` and `store.`):**
   - **Cookie:** name `mk-cust` (custom `cookieOptions.name`); `Domain=.makolamarketplace.com` (in other environments, the configured root domain without its port); `Path=/`; **HttpOnly**; `Secure` outside development; `SameSite=Lax`.
   - **Server-only reads:** customer sites read the session **only on the server** (Server Components, Server Actions, route handlers). No browser Supabase client holds a customer session; the tracking page polls through the server. JavaScript, including injected script, cannot read the token.
   - **Sign-in and sign-out** happen once for both sites. The proxy refreshes the session on customer auth routes.
   - **Staff accounts rejected:** customer sign-in uses email + password (or a magic link) and rejects staff accounts with a uniform error. A staff JWT presented in `mk-cust` is treated as signed out.
3. **Staff accounts (separate identities):**
   - **Creation:** by invitation only, through the server with the secret key. Login is by **username + password**. The auth email is a synthetic, non-deliverable address (`{staff_member_id}@staff-login.makolamarketplace.com`), so a person's personal customer account and their staff account never collide.
   - **Recovery:** password resets are done by managers (temporary password + `must_change_password`). TOTP MFA is required for privileged roles.
   - **Linking guards:** triggers prevent `staff_members.auth_user_id` from linking to a customer account, and `customers.auth_user_id` from linking to a staff account.
   - **Database enforcement:** `private.my_outlets()` requires `account_type = 'staff'` in the JWT.
4. **Staff sessions:**
   - **Cookie:** name `mk-staff`; host-only (no `Domain`) on `admin.` and, separately, on `pos.`; **HttpOnly**; `Secure`; `SameSite=Lax`.
   - **Realtime:** staff pages that need it fetch a short-lived access token from a same-origin endpoint (`GET /api/session/realtime-token`, same-origin check). The refresh token is never readable by JavaScript.
   - **Session limits:** a 12-hour cap (checked in SQL and the app) and the POS idle lock.
5. **Staff surfaces never live on customer hosts** (ADR-042). The customer cookie reaches staff hosts but is HttpOnly and ignored there.

**Hardening that comes with a parent-domain cookie:**
- Every `*.makolamarketplace.com` name must be first-party. No third-party CNAMEs on the domain (marketing tools use another domain).
- Quarterly DNS review for dangling records (subdomain takeover would expose the customer cookie).
- No wildcard DNS.
- Strict CSP on all hosts.

**Development parity:**
- The customer cookie domain comes from `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN`. M1.8 verifies that the target browsers share `Domain=localhost` cookies across `*.localhost`.
- If a browser refuses them, local SSO testing runs on `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=localtest.me:3000` (public DNS resolving to 127.0.0.1), and Playwright covers SSO there and on staging (R-30).
- **Result (M1.8, 2026-12-20):** Chrome refused the `Domain=localhost` cookie, so development and CI use `localtest.me:3000`. `pnpm test:auth-cookies` passes there in Chrome, Edge and Firefox (DOMAIN §3.8).

**Alternatives.**
- Host-only sessions with a one-time-code handoff (ADR-004's SSO design): more moving parts and a redirect on the first visit to each site. Not needed once the cookie is HttpOnly and staff surfaces are separate.
- Separate Supabase projects for staff and customers: strongest isolation, but splits the database. Rejected.

---

## ADR-041 — Kitchen customer storefront reproduces the reference storefront style

**Status: Accepted (owner decision 2026-12-19).** Supersedes ADR-017.

**Decision.**
- **What is reproduced:** the Kitchen customer site at `kitchen.` reproduces the **rendered** style of the reference app's storefront, as served by the running reference:
  - Figtree;
  - brand red `#b11111` (hover `#8e0e0e`; to confirm, Q-25);
  - the white header with search pill, delivery/pickup switch and red cart pill;
  - the left sidebar (MENU, Home, categories, Orders, Favorites, Account) with its **account panel**;
  - dish cards, item dialog, full-page cart, checkout cards;
  - the bottom tab bar on phones.
- **Source of truth:** the specification is in [UI_UX_DESIGN_SYSTEM.md §5](UI_UX_DESIGN_SYSTEM.md#5-kitchen-customer-storefront-kitchen--reference-storefront-style-adr-041), written from inspection, with no source code copied (ADR-001).
- **Corrections in the new build** (behaviour and accessibility, not appearance):
  - the account panel shows the signed-in customer (the reference always showed the guest prompt) and adds Sign out;
  - text contrast and touch targets meet WCAG AA without visible change;
  - dialogs get focus management.
- **Scope:** Favourites are built for K1 (they are in the sidebar). Rewards is hidden until a programme is defined (Q-23).
- **What stays unchanged:** the POS keeps the POS design system (the back office follows ADR-043), and the landing page keeps its own brand. The Store storefront style is decided at Phase 4 (default: this same customer design system, since the account is shared).

---

## ADR-042 — Dedicated staff host `admin.` for the back office and the KDS

**Context.** The Kitchen dashboard lived at `kitchen./admin`, the same origin as the public storefront. With customer single sign-on (ADR-040), the origin isolation of staff surfaces matters more (review F-37).

**Decision.**
- **Host and routes:** a new host `admin.makolamarketplace.com` (local `admin.localtest.me:3000` since M1.8; first `admin.localhost:3000`) serves:
  - `/kitchen/…` (Kitchen management);
  - `/store/…` (Phase 5);
  - `/platform/…` (platform admin);
  - `/devices`, `/printers`, `/print-routes`;
  - `/kitchen/kds` (staff-mode KDS);
  - `/kds` (paired displays).
- **Access control:** sections are shown by permission.
- **Customer hosts:** `kitchen.` and `store.` serve customers only. Requests to `/admin` there get a 308 redirect to `getAppUrl("admin", "/kitchen")` (or `"/store"` on the Store host).
- **Hardening on `admin.`:**
  - `X-Robots-Tag: noindex`;
  - a stricter CSP (no third-party scripts);
  - its own sign-in at `admin./sign-in`;
  - staff cookies only.
- **Unchanged:** `pos.` remains the separate cashier host.

**Cost.** One more registry entry, DNS record, certificate and redirect-URL set. Benefit: a compromise of the public storefront cannot act with staff sessions; staff and customer cookies never share a host.

---

## ADR-043 — Back office reproduces the reference admin style (Makola Admin)

**Status: Accepted (owner decision 2026-12-19).** Supersedes the styling part of ADR-011 for the back office. The POS is unchanged.

**Context.** ADR-011 styled the Kitchen dashboard with the POS design language, and UI_UX §8 had excluded the reference admin's DoorDash-red style. The owner reviewed the running reference admin (`http://127.0.0.1:3310/admin`) and decided: "I will also maintain this admin interface style."

**Decision.**
- **Scope.** The back office on `admin.makolamarketplace.com` reproduces the reference admin's final rendered style (section 13 of its `admin.css` and the shared tokens) as a new token set, `admin.css` (`.theme-admin`). That style is:
  - Figtree on white;
  - a 64px top bar and a 220px rail with collapsible groups, which becomes a 72px icon rail at ≤1023px and a drawer at ≤767px;
  - pill buttons and borderless filled inputs;
  - 12px-radius bordered panels and tables with uppercase headers;
  - the brand red `#eb1700`, fixed.

  The full specification is in [UI_UX_DESIGN_SYSTEM.md §4](UI_UX_DESIGN_SYSTEM.md).
- **Adapted to this platform:**
  - the caps line under "Makola" names the current division (KITCHEN ADMIN, STORE ADMIN, PLATFORM ADMIN);
  - the reference's restaurant pill becomes the division pill and switcher;
  - the navigation groups keep the reference's names and icons but contain this platform's modules, plus a Location group for devices and printing;
  - staff sign in with a username (ADR-013, ADR-040).
- **Fixed without changing the look:**
  - small notes use `#606060` instead of the failing `#8a8a8a`;
  - green text on tints uses `#006b25`;
  - accent text on tints uses `#d81500`;
  - the table-title hover uses `#c81400`;
  - the switch's off-track gets a 1px ring;
  - "new" and "cancelled" pills use different tones;
  - leftovers from older style layers are dropped;
  - pages get loading skeletons.
- **Not changed:**
  - the POS keeps Flat POS (§3);
  - the KDS keeps its distance-reading design (§4.8), shown inside the admin shell in staff mode;
  - the landing page and the Kitchen storefront keep their own languages (§2, §5).

**Why.** The owner knows and likes this admin. It is a complete, coherent system with sensible accessibility basics: visible focus, native dialogs and reduced motion. Reproducing it costs about the same as styling the admin with the POS tokens.

**Trade-offs.**
- Staff now see two design languages: the back office and the POS. They are separate hosts with separate jobs, as they were in the reference.
- The admin red (`#eb1700`) and the storefront red (`#b11111`, Q-25) differ, exactly as in the running reference.
- White on `#eb1700` passes AA by a hair (4.51:1), so the admin red must not be lightened.

---

## ADR-044 — Offline-first hybrid: a Makola Local Operations Server at each location

**Status: Accepted (owner decision 2026-12-20: "approved, build the local server after K1").** The spike (L1) still has to pass before the build, and ADR-039 is superseded only when pilot L6 passes. Until then ADR-039 stays in force and no offline operation is claimed. Open details: Q-28 to Q-33.

**Context.** The owner requires internal operations to continue without the internet: the POS, the Kitchen display, printing, inventory, receiving, procurement and assets. ADR-039 made v1 cloud-dependent with a manual fallback, and deferred offline operation to a future project (M6.7). The full evaluation is in [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md).

**Decision (recommended).**
- **Hardware:** each location runs a **Makola Local Operations Server** (LOS): a Linux mini PC on a UPS, with a recommended warm standby.
- **Software on the LOS:**
  - the self-hosted Supabase core services, running the **same migrations** as the cloud;
  - the same Next.js app built for the site (`MAKOLA_DEPLOYMENT=site`), serving the location's staff hosts;
  - a sync agent (`apps/sync`);
  - the Local Bridge;
  - backups.
- **Staff apps at the location always use the LOS,** online or offline. There is no mode switch and no silent fallback to the cloud.
- **The cloud stays the system of record** for customers, online ordering, the catalogue, staff identity and consolidated reporting.
- **Online ordering for a location pauses automatically** while that location is disconnected.
- **Location hostnames** live on a separate domain with split-horizon DNS and DNS-01 certificates. Connections are outbound-only.

**Alternatives.**
- Cloud-only with LTE failover (ADR-039). It stays the baseline and remains recommended alongside the LOS.
- Per-device offline replicas: devices cannot see each other offline, and every workstation becomes a writer.
- Two-way database replication: no business-level conflict handling, and WAL retention during outages.
- Local-only.

**Trade-offs.**
- No cloud cost saving at this scale.
- About $1,500–3,000 one-time and $170–750 a month more, mostly maintenance labour.
- About 10–14 weeks of engineering.
- The LOS becomes the component whose failure stops operations, which requires a UPS, a standby and tested restores.

---

## ADR-045 — Single-writer data ownership and event synchronization

**Status: Accepted with ADR-044 (2026-12-20).**

**Decision.**
- **Single writer.** Every record has exactly one owner that may change it: the cloud or one site. Ownership is declared per table and origin in `sync.ownership_rules` and enforced by a guard trigger (`private.assert_owner()`). Non-owners send **requests**, which the owner applies or refuses.
- **Online orders.** The cloud owns the header, the customer and the online payments. Each fulfillment group is **handed over** to the site when the site acknowledges it; its status is site-owned from then on.
- **Site to cloud.** A transactional **outbox**: one versioned event per aggregate change, written in the same transaction. Batched, ordered, authenticated upload to `api.sync_ingest`, with an inbox keyed by `event_id` (idempotent) and per-event acknowledgements. Retries never end and an event is never dropped. Rejected events go to a visible failure queue.
- **Cloud to site.** A per-site change log, pulled with `api.sync_pull`; the cursor is stored in the same local transaction. Data-free wake-up signals plus a 60-second idle pull.
- **Facts are not rejected for business reasons.** Stale prices, permissions revoked during an outage and oversells are recorded and **flagged** for review.
- **Identifiers:**
  - UUIDv7 primary keys generated by the origin;
  - daily order counters partitioned by origin: site 1001–4999, cloud 5001–8999 (**amends ADR-025**).
- **Order creation (amends ADR-008).** Orders are still created only by `api.place_order`, in the cloud or on a site. The cloud's ingest **replicates** site orders without re-pricing; it validates them against the catalogue version they record.
- **Sites as devices (amends ADR-027).** A new device kind, `site_server`, authenticates the LOS. It can call only `api.sync_*`, within its own location. The LOS never holds the cloud secret key.
- **Print jobs and signals (amends ADR-030, ADR-038).** Print jobs and operational signals are local to the site. The cloud signals sites only to wake their sync agents.

**Why.** Single ownership removes write-write conflicts by construction. Event-level synchronization carries business meaning, works over outbound HTTPS, survives interruptions and is idempotent end to end.

---

## ADR-046 — Inventory across sites and the cloud

**Status: Accepted with ADR-044 (2026-12-20).** Amends ADR-022.

**Decision.**
- **Movements only.** Only `inventory_movements` replicate. They are append-only and owned by the site of the stock location. Levels are derived on each side and never sent. Corrections are movements.
- **Local sales** check the site's exact local stock in the same transaction.
- **Online sales** of tracked items draw on an **allocation** that the site grants to the cloud (site-owned grants). The cloud records its own reservations against the grants (cloud-owned). The sale movement is written by the site when the order is handed over.
- **Transfers between sites** are paired `transfer_out` and `transfer_in` facts linked by a transfer id. Stock is "in transit" in between.
- **Oversells** that still occur are recorded, flagged and resolved by staff (substitution, refund or adjustment). A nightly check replays each ledger to compare levels between the site and the cloud.

**Why.** Overwriting quantities loses history and races. A ledger plus bounded allocations prevents double selling, with a known and tunable residual risk.

---

## ADR-047 — Unified staff identity, workspaces and cross-application sign-in

**Status: Accepted (owner brief of 2026-12-20, "Unified staff identity, cross-application access and workspace redirection"). Navigation (§3–4) amended by ADR-050.** Amends ADR-040 (staff sessions), ADR-042 (sign-in and workspace routes) and ADR-013 (PIN, approvals). The session mechanism below is the recommended implementation of the brief. Owner answers of 2026-12-20: Q-34 confirmed (`kitchen.` and `store.` stay customer-only); Q-35 PINs stay in Phase 6; Q-36 the default workspace is set by administrators or managers only.

**Context.**
- The owner requires one staff account for every Makola application. After sign-in, staff are redirected to a default workspace, or choose one from a Staff Workspace Selector. They switch between applications without entering credentials again.
- Every application must still enforce its own authorization.
- ADR-040 already gives each employee **one** staff account (username, separate from any personal customer account), valid on `admin.` and `pos.`. Its sessions are host-only, so moving from `admin.` to `pos.` currently asks for the password again.

**Decision.**
1. **One staff identity.** One staff account per employee, as in ADR-040, valid in every staff application in the cloud and, after Phase L, on the location's server. Customer and staff accounts stay separate (Q-10). Customer and staff surfaces never share a host:
   - staff applications are `admin.` (every management module, as paths) and `pos.`;
   - `kitchen.` and `store.` stay customer-only and offer a **Staff sign-in** link to the staff sign-in page (Q-34). *Changed 2026-12-22 (owner): not on the customer sign-in screens.*
2. **Access comes from permissions, never from a single role field:**
   - **multiple roles** per employee, each scoped by division and location (existing);
   - **application entry permissions**: `pos.access` (existing) and a new `admin.access`;
   - **module permissions**: existing keys, plus new keys added with each module (procurement, receiving, assets);
   - **individual grants** of single permissions to one employee, optionally time-limited (`staff_permission_grants`);
   - **approval permissions**: a manager can authorize one action on a cashier's session;
   - **account status**: invited, active, suspended, deactivated.

   A Kitchen permission never implies Admin, Store or POS access. Each application, module, API and RLS policy checks its own permission.
3. **Workspaces.** A workspace is a destination: an application plus a path, for example `pos` → register, or `admin` → `/kitchen`, `/store`, `/platform`, `/procurement`.
   - A workspace **instance** adds a division and/or location ("Kitchen management · Bellfort").
   - The registry lives in `@makola/config` and is mirrored in a seeded `workspaces` table. `api.my_workspaces()` returns the instances the caller is authorized for, using the same permission functions as RLS.
   - Admin modules are workspaces under `admin.`, not separate subdomains.
4. **Redirect after sign-in:** a valid requested `next`, then the employee's default workspace (if still authorized; set only by holders of `staff.manage`, Q-36), then the only authorized workspace, then the Workspace Selector. With none, an "No workspace assigned" screen. **The redirect is navigation only.** Every target re-checks authorization on the server and in the database.
5. **Cross-subdomain sessions: host-only cookies plus a secure handoff.**
   - Staff cookies stay **host-only** (`mk-staff`, HttpOnly, Secure, SameSite=Lax) on each staff host, so a staff session is never sent to customer hosts or any other subdomain.
   - One sign-in creates a **session family**. Switching to a workspace on another staff host performs a **handoff**:
     1. the source server creates a single-use, 60-second secret bound to the family, the target application and the target path (stored hashed);
     2. the secret is sent to the target in an auto-submitted **POST body**, never in a URL;
     3. the target checks the `Origin` is a staff host, redeems the secret atomically, re-checks status and authorization, and creates its own session in the same family. The session is minted server-side through `@makola/database/admin`.
   - The family carries the **original sign-in time** (the 12-hour cap does not restart) and the **MFA verification**, so privileged staff do not repeat TOTP when they switch. Step-up re-authentication for refunds still applies per action.
   - **Sign-out** on any host ends the whole family. Suspension and deactivation end every family of the employee immediately. The database refuses a session whose family has ended, even before its access token expires.
6. **Permissions are never copied into the JWT.** They are evaluated per request in SQL, so role changes, revocations and suspensions take effect on the next request ("immediate when online").
7. **Manager approval.** Permissions marked `approvable` can be satisfied for one action by a manager present at the device. The manager enters a username and password (plus TOTP for MFA permissions), or, from Phase 6, a PIN on a registered terminal (Q-35). This creates a single-use approval (2 minutes, bound to the action, target and requesting session). The approver must hold the permission at that outlet and cannot approve their own request. Both people are audited.
8. **Offline (Phase L, ADR-044).**
   - The location's server holds replicated staff identities, roles, grants, workspaces and status.
   - Staff sign in locally with the same credentials; families, handoff, the 12-hour cap and approvals work the same.
   - Privileged permissions lapse after 72 hours without a sync; a manager can suspend staff locally.
   - Authentication audit events sync up with priority. See OFFLINE_FIRST §13.3–13.4.

**Alternatives.**
- **One parent-domain staff cookie** (`Domain=.makolamarketplace.com`). Simplest: one session, instant switching. Rejected, because the staff session (often aal2, with administrative power) would be sent to customer hosts and to any current or future subdomain. A subdomain takeover or a header-logging bug on a customer page would then expose staff sessions. That reverses the isolation ADR-040 and ADR-042 rest on. Kept as a fallback if the handoff spike fails (M1.8).
- **Staff pages on `kitchen.` and `store.`.** Rejected: it would put staff sessions on public storefront origins (ADR-042, CLAUDE.md rule).
- **Supabase as an OAuth/OIDC provider between our own hosts.** Heavier than needed for first-party hosts; revisit if third-party staff tools appear.
- **Tokens in URLs or `localStorage` synchronization.** Forbidden.

**Trade-offs.**
- The handoff adds about one redirect (under 300 ms) on the first visit to each other staff host in a session.
- It adds two small tables (families, handoffs) and server code that uses the secret key to mint a session. That code is confined to one audited function.

**Implementation note (M1.8, 2026-12-20).**
- The session-minting spike passed with Supabase CLI 3.7.0 and supabase-js 2.120.1: an admin-API magic-link token, verified server-side, gives an `aal1` session with the staff claims in about 70 ms; a replayed token is refused and no email is sent. The parent-domain fallback is not needed.
- Supabase keeps one pending token per user, so two simultaneous handoffs of one employee can cancel each other's token. `mintStaffSession` retries up to three times.
- The handoff secret is bound to the workspace instance (key, division, location) rather than to a free path; the target always redirects to that workspace's registered path.
- Opening a workspace is a Server Action (`openWorkspace`), not a JSON endpoint.
- Development runs on `localtest.me` (ADR-040 development parity, R-30).
- Deferred, with their milestones, in SECURITY §12: the first-sign-in password change and the grant and default-workspace screens (M3.3), TOTP approvals (M2.8), the POS idle lock (M2.7) and the CSP `form-action` rule (M3.8).


## ADR-048 — Deployment pipeline, launch gate and observability baseline

**Status: Accepted (M1.9, 2026-12-20).** Implements ADR-010 (Vercel and Supabase) and ARCHITECTURE §9. The cloud accounts themselves are provisioned by the owner (DOMAIN §7). **Amended by ADR-081 (2026-12-22):** the production gate, the staging target, the order-email step and CI were reworked.

**Context.**
- ARCHITECTURE §9 requires migrations to run before the app is promoted, with manual approval for production.
- Vercel's Git integration deploys on every push, in parallel with any workflow. A new app could therefore go live before its migrations, or while production approval is still pending.
- Roadmap M1.9 requires production domains to serve only the landing page and holding pages until the Kitchen launch. Since M1.8, the Kitchen, Store, back-office and POS hosts have working sign-in pages, which would otherwise be live against the production database.

**Decision.**
1. **Deploys come only from GitHub Actions.** `apps/web/vercel.json` turns off Git deployments for `main` and `staging`; other branches keep Vercel previews. The `Deploy` workflow runs after CI passes for a push to `staging` or `main`. It applies migrations (`supabase db push`), pushes the hosted auth settings and email templates (`supabase config push`, which needs an active `remotes` block for that project), then builds and deploys with the Vercel CLI (`vercel build`, then `vercel deploy --prebuilt`). Finally it smoke-tests the hosts. Production runs in a GitHub environment with required reviewers, so nothing starts before the manual approval.
2. **Launch gate.** `MAKOLA_LIVE_APPS` lists the apps a deployment serves. Unset, production serves only `landing`. In the proxy, every page of a non-live app becomes the internal `/holding` tree (a holding page, `noindex`), and every API except `/api/health` returns 404. Launching an app means changing the variable and redeploying. Sign-in, the session cookies and the Supabase project are never reachable through a non-live host.
3. **Environment pinning.** `DEPLOYMENTS` in `@makola/config` names the staging and production roots and, once created, their Supabase project refs. Builds (`next.config.ts`) and server start-up (`instrumentation.ts`) refuse:
   - production without `SUPABASE_PROJECT_REF`;
   - a production Supabase URL that is not that project;
   - production on any other root domain;
   - any other environment pointing at the production project.
4. **Observability baseline.**
   - **Errors:** Sentry for browser and server errors, loaded only when `NEXT_PUBLIC_SENTRY_DSN` is set and never in development. Every event is scrubbed first: no cookies, headers, bodies or user objects; no query strings or fragments; opaque path tokens and email addresses masked.
   - **Uptime:** `/api/health` on all five hosts, checked every 15 minutes by a scheduled workflow.
   - **DNS:** a daily hygiene check (no wildcard, nothing on `staff-login`, app hosts on Vercel and not proxied).
   - Supabase and Vercel logs as provided.

**Alternatives.**
- **Vercel Git integration with "promote after approval".** Rejected: the order "migrations first" would depend on dashboard settings outside the repository.
- **Vercel deployment protection or a password on production hosts before launch.** Rejected: visitors to the landing page must see it, and a password page does not stop a server-side sign-in route from existing.
- **Removing the auth routes from production builds.** Rejected: one build per environment is simpler and testable. The gate is a single, unit-tested routing decision.
- **A hosted uptime service only.** Deferred to the owner (Q-38). The workflow is a free baseline, but GitHub may delay scheduled runs, so it is not a pager.

**Consequences.**
- Two accounts' tokens live in GitHub environment secrets: Vercel, and a Supabase access token plus the database password. Each is scoped to its environment.
- A failed deploy after migrations leaves the old app running on the new schema. Migrations must stay backward compatible (expand, migrate, contract), as ARCHITECTURE §9 already requires.
- The Sentry SDK adds a dependency. With no DSN, no client code is loaded.

---

## ADR-049 — Vivid landing page, product links and one global cart

**Status: Accepted (owner request, 2026-12-20).** Supersedes the "reproduce the landing page exactly" part of ADR-018 and UI_UX §2 for the look and the product section. Business details, hours, the hero video and its copy stay as on the reference page.

**Context.** The owner found the reproduced landing page dull next to the reference storefront, asked for brighter colours, no cart actions on the landing page, product clicks that open the product's page on the Kitchen or Store site, and one cart visible everywhere, including the landing page. Later the same day the owner asked for a cleaner layout with less text, more spacing and a larger hero.

**Decision.**
1. **Look.** The landing page uses the storefront palette and Figtree (`storefront.css`, UI_UX §5.1) with a thin landing layer (`brand.css`: red utility bar, photo hero, dark footer). The header is one row: logo, plain links (Restaurant and Groceries open the division sites, Categories, Visit us), search and the cart; on small screens it wraps to three rows and the links and search tuck away while scrolling down (UI_UX §2.3). The hero is full width and about 78% of the viewport tall. Section intros were removed. Product filters sit with the products only. The `visual` Playwright project is retired for this app: it now runs only with `MAKOLA_VISUAL_TARGET` pointing at the reference page, and the baselines in `e2e/reference/` are kept as the record of the reference and are never regenerated from this app.
2. **Products.** Landing product cards come from the public online catalogue (`sellable_items` read with the publishable key and no session, so RLS decides what a visitor sees), with a division badge and the division's price. Each card links to `kitchen.<root>/menu/<slug>` or `store.<root>/products/<slug>`. Category tiles link to the category anchor on the division's home page. The landing page has no add-to-cart.
3. **Product pages.** The Kitchen and Store home pages list the online catalogue by category; product pages offer variants, modifiers and quantity and add to the cart. Items sold by weight are shown as in-store only (ADR-035).
4. **One global cart.** The cart is one HttpOnly cookie, `mk-cart`, on the parent domain (like `mk-cust`), so the landing page, Kitchen and Store share it. It holds only offering ids, variant ids, modifier ids and quantities (packed, versioned, at most 40 lines (20 until ADR-084), under 3.6 KB), never a price or name. `GET /api/cart` prices it from the live catalogue on every read; `POST /api/cart` checks every new line against the catalogue (sold online, unit-priced variant, valid modifiers within limits) and requires `x-makola-client: web` plus a same-origin `Origin`. Staff hosts answer 404. The cart panel groups lines by division; each division checks out on its own site. Online checkout is not built yet, and the panel says so. Checkout will re-price through `api.quote_cart` / `api.place_order` as before.
5. **localhost.** In development only, a request to `localhost` or `<app>.localhost` is redirected (307) to the same path on the configured root (`localtest.me:3000`), so `http://localhost:3000` works and the customer cookie still works (R-30).
6. **Demo data.** The demo seed (`02_catalogue.sql`, never loaded in production) adds dishes and groceries with photos (uploaded to `product-images` from `supabase/seed/images` by `config.jsonc`) and turns the Store's online catalogue on, so both divisions can be shown. Production keeps the Store offline until Phase 5 (ADR-033); the pgTAP tests set that state explicitly.
7. **Kitchen menu = the register layout.** At the owner's request (same day), `kitchen.` opens on the menu laid out like the POS register (UI_UX §3.3: search bar, All Items / Popular chips, a tile grid with POPULAR badges and category-icon placeholders, the "Order Cart (n)" panel with subtotal and checkout), with the owner's "Makola DELI" wordmark and the storefront sidebar of UI_UX §5.4 (MENU, Home, one row per category with its Lucide icon, then Orders, Favorites, Account). It is built from the same `@makola/ui/pos` components (TopBar, SearchField, ProductTile, CartPanel, CartLine, TotalsBox, ActionButton) that the cashier register on `pos.` will use, rebuilt from the design spec: no code was copied from the reference app. The customer page and the cashier register stay separate apps on separate hosts (ADR-040/042); only the components are shared. `kitchen./menu/<slug>` opens the same page with that dish's options dialog open; a dish with one unit price and no options is added in one tap. Categories carry an `icon` (Lucide name) in the demo seed. The cart panel is the global cart above, and Checkout stays disabled until online checkout is built. Tapping a tile opens the dish; the round red + under the photo adds it (or opens the options when there is a choice). A small heart saves a dish to Favorites, listed by the Favorites chip and sidebar row; favorites are kept on the device only (offering ids in `localStorage`, nothing personal) until the account area gets a `customer_favorites` table. One "Added to your order" card shows at a time: a new add replaces it and the old one fades. Cart changes from the browser run one at a time, so quick taps all count (the cart is one cookie). Orders links to `/account` until order history exists. The landing page now shows four favorites per division (photos first) and links its category tiles to the new Kitchen categories. The Store keeps the storefront home and product pages.

**Why a cookie and not localStorage.** localStorage is per origin, so each subdomain would have its own cart. A server-side cart table would need an anonymous identity and cleanup. A small ids-only cookie on the parent domain is shared by every customer host, is unreadable by page scripts, and needs no new table. Nothing in it is trusted: malformed lines are dropped and prices always come from the database.

**Consequences.**
- ARCHITECTURE §5.3 and SECURITY §5 describe the new cart. The cart cookie is also sent to `admin.` and `pos.` (parent domain), which ignore it.
- The landing page is regenerated every minute and reads the catalogue at build time; if the catalogue cannot be read, it still renders and says the menu is being updated.
- Product images are served straight from the public `product-images` bucket (already 900px WebP in the demo); image resizing for uploaded photos arrives with the catalogue editor (M2.2).

---

## ADR-050 — Four applications, one Admin with modules, a compact app switcher

**Status: Accepted (owner brief of 2026-12-20, "Refine Makola workspace and application structure"). Amends ADR-047 §3–4.** Owner answers of the same day: staff take orders on the POS, so `kitchen.` stays customer-only (Q-34 unchanged); Admin modules not built yet are listed with a "Soon" tag; the sidebar groups modules in collapsible sections, like the reference admin, keeping its Orders, Point of sale, Customers (CRM), Finance and Settings groups (Settings is named Administration here); and Finance needs **no second sign-in**, unlike the reference.

**Context.** ADR-047 presented every destination as a workspace: "Kitchen management", "Devices and printing", "Platform settings" and so on, chosen from a selector or a "Switch workspace" menu. As modules multiply (procurement, receiving, inventory, assets, maintenance, staff), that list would grow without bound and make administrators pick a destination at every sign-in.

**Decision.**
1. **Four applications.** Makola **Admin** (`admin.`, management of the whole business), Makola **Kitchen** (`kitchen.`, the Kitchen's customer site), Makola **Store** (`store.`, the Store's customer site) and Makola **POS** (`pos.`, the cashier application for both divisions). No other application or subdomain is created for a department or function, and no Operations application.
2. **Staff see two of them.** Staff work in Admin and the POS. The customer sites stay customer-only (ADR-040, ADR-042, Q-34): staff take orders on the POS. The KDS remains an operational screen paired to a kitchen display (`admin./kds`, M2.6), not an application or a workspace.
3. **Admin is one application with modules.** Every management function is a path of `admin.` with its own page and workflow, sharing the Admin frame, authentication, authorization, services and data. The sidebar groups them (`components/admin/admin-nav.ts`):
   - **Dashboard**, shown to every Admin user and scoped to what they may see: location-wide figures (whole transactions across divisions) need `admin.dashboard`; everyone else sees their own divisions;
   - **Business:** Kitchen (menu and products), Store;
   - **Orders:** orders, opening hours;
   - **Point of sale:** POS devices, POS activity;
   - **Customers** (the CRM): customers, promotions, rewards;
   - **Inventory:** stock levels, suppliers, purchase orders, receiving, transfers, adjustments, stock counts;
   - **Finance:** overview, transactions, refunds, payouts, reports;
   - **Resources:** devices (KDS displays, printers, print routes and the print queue), assets, maintenance;
   - **Administration:** settings, notifications, staff, IAM (identity and access management: roles and permissions), approvals, audit log.

   Groups are collapsible; the group holding the current page opens by itself. A working module is a link shown only to staff whose workspaces include it. A placeholder page carries "Soon"; a module not built yet is listed greyed with "Soon" and no link. Admin modules are never separate subdomains.
4. **Workspaces stay underneath.** The registry (`@makola/config`), the `workspaces` table, `api.my_workspaces()`, `requireWorkspace`, default workspaces and the handoff are unchanged: they authorize each module and carry the switch between hosts. Only their presentation changes. No migration.
5. **App switcher.** A compact icon button ("Switch app") in the header of Admin and the POS lists only the applications the employee may open, current one ticked; with one application it is not shown. Another host opens through the existing handoff, without a second sign-in. The selector page (`/workspaces`) becomes **Choose an app**, reached only when nothing is open yet or a switch fails.
6. **Landing.** A safe `next`, then the default workspace, then the first application the employee may open, **Admin before POS**, on its entry module (the dashboard if authorized, otherwise the first module in registry order). Administrators land on the Admin dashboard; cashiers on the register; nobody lands on a selection screen when something is available (`chooseLanding`, `appEntries`).
7. **No second sign-in inside Admin.** Unlike the reference, Finance (and every other module) opens with the staff session: the module's permissions, plus the TOTP already verified for the session family when the employee's roles require MFA (SECURITY §8, §12.4). The only extra check is per action, not per module: a refund needs a TOTP code from the last 5 minutes (SECURITY §6).
8. **Authorization is unchanged.** Hidden links, the switcher and the landing are navigation only. Every module page calls `requireWorkspace` (403 otherwise) and the database checks every row.

**Alternatives.**
- **Keep the workspace selector.** Rejected by the owner: one more screen at every sign-in, and a list that grows with each module.
- **Staff pages on `kitchen.` and `store.`.** Not needed (staff use the POS) and rejected by ADR-042 for session isolation.
- **Rename workspace paths (`/location` → `/devices`, `/platform` → `/settings`).** Deferred: the paths are mirrored in the database and the handoff, so renaming needs a migration while staff only see sidebar labels.
- **Hide unbuilt modules.** The owner preferred to show them with "Soon", so the structure is visible from day one.

**Consequences.**
- Every Admin page uses `AdminShell`; the POS keeps the staff frame with the app switcher until its register arrives (M2.7).
- An employee with Kitchen duties and a POS role lands in Admin; a manager can set their default to the register (Q-36, M3.3).
- A cashier for both divisions opens the POS on their first register (Kitchen). The register will offer both divisions (M2.7).
- New modules add a registry entry (and the matching migration row), a page that calls `requireWorkspace`, and an `admin-nav.ts` entry with `href` and `workspace`.

## ADR-051 — The Makola account pages live on the main site

**Status: Accepted (owner decision 2026-12-20).** Amends ADR-040.

**Context.**
- The landing page's Sign in and Create account sent visitors to `kitchen.`, so a person who came for groceries signed in inside the Kitchen's menu frame.
- ADR-040 already shares one customer account across the customer sites, through the HttpOnly `mk-cust` cookie on the parent domain. Browsers already send that cookie to the main site; the main site simply never read it.

**Options.**
1. Account pages on the main site, branded Makola Marketplace (chosen).
2. A separate `account.` subdomain. Rejected: a new host, DNS name and registry entry for the same result.
3. Keep sign-in on `kitchen.` and hide the Kitchen frame when the visitor comes from the landing page. Rejected: the address still says `kitchen.`, and the page would depend on a "came from" flag.

**Decision.**
1. The main site (`makolamarketplace.com`, app `landing`) is a **customer host**: `APPS.landing.audience = "customer"`. No app has the old `public` audience any more.
2. It serves `/sign-in`, `/sign-up`, `/forgot-password`, `/account`, `/account/password` and `/auth/confirm` with the shared customer pages (`components/customer-auth`) in a Makola Marketplace frame (UI_UX §2.9). Signing in there signs the customer in on Makola Kitchen and Makola Store, and the reverse.
3. The header's Account menu links to these pages and returns to the market after sign-in (`next=/`). Signed in, it greets the customer by first name and offers My account and Sign out.
4. The landing page itself stays cached and never reads the session. The greeting comes from `/api/me` (no-store, same-origin), as on the Kitchen site (SECURITY §7.2).
5. Email links from the main site return to `https://makolamarketplace.com/auth/confirm`, which is added to the Supabase redirect allow-list in every environment.
6. Makola Kitchen and Makola Store keep their own sign-in pages for people already shopping there.

**Security.**
- Nothing new reaches the browser. The session stays in the HttpOnly parent-domain cookie, and no browser Supabase client holds it.
- Customer and staff still never share a host. The staff cookie stays host-only on `admin.` and `pos.`, and a staff account cannot sign in on the main site (the same checks as on `kitchen.`).
- Server Actions on the main site get Next.js's Origin check; the proxy refreshes the session only on `/account` and `/auth` there, as on the other customer hosts.
- The main site's exposure was already set by ADR-040: the cookie is scoped to the parent domain, so it was always sent there.

**Consequences.**
- `/api/me` answers on the main site.
- The e2e `auth` project covers signing up on the main site, the greeting, the shared session on `kitchen.`, sign-out everywhere, and the return to the market after sign-in.

## ADR-052 — Collection deadline: uncollected pickup orders are cancelled as "Not collected"

**Status.** Accepted (owner decision, 2026-12-20: "Cancel as 'Not collected'"). Part of the owner's brief "Checkout and Payment Improvements", whose aim is to avoid losses from orders nobody collects. **Amended by ADR-090 (2026-12-22):** the deadline, the reminder and the "ready" email are per order, from the last part ready; a part not collected keeps its charge (`charge_kept`).

**Context.** Pay at pickup is the only payment option until online payments (M3.6). Food that is made and never collected is a loss, and the owner asked for a simple, configurable deadline. The brief rules out deposits, risk scoring, approvals and loyalty rules.

**Decision.**
- Each outlet has `division_locations.collection_deadline_minutes` (default 60, from 15 to 1440). The deadline (`private.collect_by`) runs from the later of the time the order was ready and the pickup time the customer chose.
- `private.expire_uncollected()` runs every minute (pg_cron). It queues one `pickup_reminder` email halfway through the window. Past the deadline it cancels the ready pickup group with the reason "Not collected" and the actor `system`, writes the audit entry `order.not_collected`, and withdraws queued ready and reminder emails.
- **Payment status stays separate from order status.** A pending counter payment is cancelled only when nothing else in the order is still open. A paid order stays paid; refunds remain a staff decision.
- Stock is not returned, because the food was made. Nothing is printed.
- Customers see "Please collect by {time}" on the order page and in the emails. Staff see "Collect by {time}" on the Admin order.

**Consequences.** There is no settings screen yet: the deadline is changed in the database until the outlet settings page (M3.3). A customer who arrives late finds the order cancelled, and staff can still hand over the food at their discretion through a new POS sale.

## ADR-053 — Order emails: outbox → pg_cron → Edge Function → SMTP

**Status.** Accepted (owner decision, 2026-12-20: "Local mail catcher now"). Implements FR-C-31 (confirmation) and FR-C-33 (ready), plus the pickup reminder of ADR-052.

**Context.** `api.place_order` and the status changes already write `notification_outbox` rows (payload `{order_id}` only). Nothing sent them.

**Decision.**
- Migration 0015 adds `api.claim_notifications(limit)` and `api.complete_notification(id, error)`. Only `service_role` may execute them.
  - A claim withdraws ready and reminder rows whose group is no longer ready. It then leases due rows (`for update skip locked`, a 10-minute lease) and returns each one rendered by `private.notification_view`: the order number, location, groups, pickup and collect-by times, items and payment status.
  - Failures are retried after 1, 2, 4, 8 and 16 minutes, and marked `failed` after six attempts. A sender that dies mid-send loses its lease, and the row is claimed again.
- The Edge Function `supabase/functions/notify-outbox` renders plain HTML emails and sends them over SMTP (nodemailer). It answers only a POST with the shared secret `x-makola-cron` (constant-time comparison, otherwise 404); `verify_jwt` is off for it.
- pg_cron calls the function every minute through pg_net, but only when rows are due. The URL and secret are in Vault (`notify_outbox_url`, `notify_outbox_secret`); until both are set, nothing is called.
- Locally, SMTP goes to the Supabase mail catcher (Mailpit, `http://127.0.0.1:55324`). `pnpm notify:dev` copies the secret from `supabase/functions/.env` (gitignored) into Vault.
- Emails carry the order number and link to the order page on `kitchen.`. **They do not carry the guest tracking token**: the outbox stores only its hash, so guests open the order from the browser they ordered on. Adding the token link is a separate decision.

**Consequences.** Production needs an SMTP account (M1.9 accounts), the function's secrets (`supabase secrets set`) and the two Vault secrets. SMS is not built.

## ADR-054 — One button corner radius: 6px everywhere

**Status.** Accepted (owner request, 2026-12-20). Amends ADR-043 (Admin's pill buttons) and the storefront's pill buttons in UI_UX §5.

**Context.** Buttons had three shapes: 6px corners on the register (POS and the Kitchen menu's All Items / Popular / Favorites chips), full pills on the storefront and Admin, and 10–12px on a few one-off buttons. The owner asked for one shape across the project, the register chips'.

**Decision.**
- Every text button and button-like control uses `--ui-control-radius`, which is **6px** in all three themes (`pos.css`, `storefront.css`, `admin.css`). That covers the shared primitives (Button, Chip, Segmented) and the app buttons: Place Order, Sign in, Edit, Add a note, coupon, the Pickup / Delivery switch (its track is the radius plus its 4px padding), time slots, the top bar's Groceries and Marketplace, View cart, sidebar rows, the dish dialog's Add and quantity stepper, the store's cart and product buttons, the 404 page and the landing page's buttons.
- Not buttons, so unchanged: round icon-only buttons and calendar dates (circles), badges, counts and "Soon" chips (pills), cards and option tiles (12–16px), and text fields.

**Consequences.** A new button takes `var(--ui-control-radius)`, never a literal radius. The landing page follows too: its pixel comparison with the reference was retired by ADR-049.

## ADR-055 — Customers can continue with Google

**Status.** Accepted (owner request, 2026-12-20: "add sign in with google for customers"; "Build it; I'll add credentials").

**Decision.**
- Supabase Auth's Google provider with the PKCE flow, server-side only.
  - The "Continue with Google" Server Action asks Supabase for the consent URL. The code verifier waits in an HttpOnly `mk-cust-code-verifier` cookie, and an optional return path waits in an HttpOnly, host-only `mk-oauth-next` cookie that lasts 10 minutes.
  - `GET /auth/callback` on the main site, `kitchen.` and `store.` exchanges the code. The session lands in the usual `mk-cust` cookie; no token ever appears in a URL or in browser storage.
  - A staff account (by `account_type` or a staff login address) is signed out at once and sent back to sign-in, as with email links.
- The button appears on sign-in and sign-up only when the server variable `MAKOLA_GOOGLE_SIGN_IN=true` is set. Its credentials are read from env: `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `_SECRET` for the local stack, and the dashboard for hosted projects. Never commit them.
- New Google accounts get their profile name from Google's `full_name` (the existing profile trigger).

**Consequences.** The owner adds the Google OAuth client, including the redirect URL `https://<project>.supabase.co/auth/v1/callback` (locally `http://127.0.0.1:55321/auth/v1/callback`), and lists each site's `/auth/callback` among Auth's redirect URLs. Until then the button stays hidden. Supabase links a Google identity to an existing account with the same verified email.

## ADR-056 — Devices and the KDS as built (M2.6)

**Status.** Accepted (2026-12-21, M2.6). Implements ADR-027, ADR-028 and ADR-038; where it differs from LOCAL_HARDWARE §5 and §7, this ADR wins and the doc says so.

**Decision.**
- **Only Kitchen displays can be added for now.** `api.create_device` accepts `kds_display` alone. Bridges wait for ADR-029 and the M3b.1 spike; POS terminals for ADR-031. *(M2.7 adds `pos_terminal`: ADR-058.)*
- **Device cookie `mk-device`** (hyphen, like `mk-cust` and `mk-staff`): HttpOnly, `SameSite=Strict`, `Path=/kds` on `admin.`, Secure outside plain-HTTP development, 400 days. The server reads it and sends the token as `x-makola-device-token` with the publishable key; the browser never sees the token.
- **Pairing codes** are 8 characters of the unambiguous alphabet. Stored as a 4-character prefix plus the SHA-256 of the whole code; single use; 10 minutes; locked after 5 wrong tries. `api.device_pair` answers `{ok:false, error}` instead of raising, so the attempt count survives. A global brake (30 failures in 10 minutes) stands in for the per-IP limit: the database does not see client IPs.
- **Revocation keeps the token hash** (the status becomes `revoked`, the signal topic rotates). The screen can then be told "disconnected by a manager" (`MAKOLA_DEVICE_REVOKED`) instead of a generic "unknown token". A revoked hash never authorises anything.
- **Permissions:** `private.has_permission` is device-aware. With a device in the request it answers from the device's capabilities and outlet, so the shared `private.transition_fulfillment` serves staff and screens alike. A screen never cancels; "Handed over" needs `kds.complete` and the screen's `allow_complete`.
- **Signals:** staff use the private `outlet:` topics; screens use a public topic `sig:<128-bit secret>` per device, learned from the board. Both carry only `{kind}` (ADR-038).
- **The Upcoming lane** shows scheduled groups releasing within the next **4 hours** (migration 0019), so a day of pre-orders cannot bury the live lanes.
- **Online / Offline** on the Devices page is derived from `last_seen_at` (within 90 s, updated at most every 30 s). There is no job that marks devices offline.

**Consequences.** Migrations 0016–0019; printing moves to the next free number. Bridge and POS-terminal kinds reuse the same tables, pairing and token rules.

---

## ADR-057 — One checkout for the whole cart

**Status: Accepted (owner, 2026-12-22). Built (M5.3, ADR-085), with the answers in ADR-083: the checkout lives on the main site, in a neutral shell, and there is one pickup for the whole order.** Proposed 2026-12-21 (owner request). Amends ADR-049 §4 ("each division checks out on its own site"). Builds on ADR-007, which already makes this the data model. **Scope: the customer online checkout only.** The POS register on `pos.` is a separate interface over the same order core (ADR-011): cashiers build orders there and take payment with `api.record_counter_payment`; they never use this checkout page.

**Context.** The global cart (ADR-049) can hold Kitchen and Groceries items at once. Today only `kitchen./checkout` exists: it takes the Kitchen lines and leaves the rest in the cart. Checking out each division separately would mean two checkouts and two payments for one visit to one building. ADR-007 already models one parent order with one fulfillment group per division and payments at order level, and `api.place_order` / `api.quote_cart` already accept several groups as long as one location sells every division in the cart. What is Kitchen-only today is the page around them: the shell (Kitchen sidebar), `splitKitchenLines`, `orderBody` (one group, `origin_app: "kitchen"`), `kitchenPickupTimes` and the Kitchen collection window.

**Decision (proposed).**
1. **One checkout point.** Every "Check out" button (Kitchen cart, Groceries cart, the landing cart) goes to one checkout page that takes the whole cart and places **one order** with **one payment** and **one fulfillment group per division** (ADR-007). The order page and the tracking link show one order number and each group's own progress.
2. **One host for checkout and order pages.** The checkout, `/orders/<ref>` and `/track/<token>` live on **one** customer host, so the guest-orders cookie stays host-only and every link has one canonical address. Proposed: the main site (a customer host since ADR-051), with `kitchen./checkout` and `store./checkout` redirecting there. Alternative to settle: keep it on `kitchen.` and accept grocery items in a Kitchen-branded page.
3. **A neutral checkout shell.** The checkout and order pages use a focused Makola shell (logo, account, cart count; no division sidebar), built from the current Kitchen checkout sections: Pickup / Delivery switch, Pickup facts with Order timing, Your details, Payment, Your order, the sticky total and one red action.
4. **Grouped by division on the page.** Your order lists Kitchen and Groceries under their own small headings, each with its subtotal. Pickup shows one address (one location) and a Ready in line per division. One Order timing choice applies to every group: ASAP releases each group when it is ready; Schedule sets the same `scheduled_for` on every group. Tax stays per group.
5. **The server decides the groups.** The browser sends only the cart (ids and quantities, from the cookie), the timing, the contact and the total it was shown. The server derives each line's division from the catalogue and builds the groups; it never takes a division, price or group from the client (existing rule).
6. **Divisions that are not open.** A division whose outlet does not take online orders (`online_ordering_enabled`, the registry status) is shown as "Not available online yet", is left out of the order and stays in the cart. The page says so before the customer pays; it never drops items silently.
7. **`origin_app`.** The enum (`kitchen`, `store`, `pos`, `integration`) gets the value for the main site, or the order records the site the customer started on. To be settled in the migration.

**Security.**
- Host separation holds: the checkout is on a customer host only (ADR-040/042/051). No staff page moves.
- Prices, totals, divisions and permissions are still computed only in `api.quote_cart` / `api.place_order`; the changed-total check and idempotency key cover all groups in one transaction, so a mixed order is placed whole or not at all.
- The guest-orders cookie stays host-only and HttpOnly on the one checkout host; tracking tokens stay single-order capabilities.
- Return and "keep shopping" links go only to registry hosts (`getAppUrl`), never to a URL from the query string.
- Server actions keep the same-origin check; the cart cookie is already on the parent domain, so the main site can read it with no new cookie.

**Performance.**
- One `quote_cart` call prices every group; `pickup_times` runs once per division in the cart, in parallel, and is short-cached.
- The page is dynamic (it reads cookies) and does not affect the landing page's one-minute regeneration.
- The cart is capped at 40 lines and a 3.6 KB cookie, whichever comes first, whatever the divisions (ADR-084).

**Risks and open points.**
- **One location.** `place_order` needs one location that sells every division in the cart. With one building this always holds; if outlets ever differ, the checkout must split the cart by location (two orders) and say so.
- **Cancellation.** `cancel_my_order` / `cancel_order_by_token` cancel the whole order. Cancelling one group (and refunding part of an online payment) needs a group-level cancel with its own deadline per division.
- **Readiness.** Groups finish at different times; the order page must show each group's status, and the "collect by" window (ADR-052) is per group.
- **Groceries specifics.** Weighed items stay in-store only (ADR-035); stock checks and Groceries pickup times must exist before its group is accepted.
- **Printing and KDS.** `route_print_jobs` already routes per group; a Groceries group needs its own printer or screen route before Groceries opens.

**Plan.** (1) Neutral shell and the grouped Your order, still Kitchen-only while Groceries is closed. (2) Move checkout and order pages to the chosen host, with redirects. (3) Server-built multi-group payload and per-division Ready in. (4) Group-level cancel and the Groceries prerequisites, then open Groceries.

**Consequences.** ADR-049 §4 changes from "each division checks out on its own site" to one checkout point. UI_UX §5.8 and ARCHITECTURE §5.3 are updated when this is accepted.


---

## ADR-058 — The POS register as built (M2.7)

**Status.** Accepted (2026-12-21, M2.7). Implements ADR-031 (approved by the owner on 2026-12-21: "Paired devices only"), ADR-013 and ADR-023, and answers Q-14 ("Yes, Kitchen and Store"). Where it differs from SECURITY §12 or UI_UX §3, this ADR wins and the docs say so.

**Decision.**
- **Tills are `pos_terminal` devices.** A till is bound to the location, not to an outlet, and has the capability `pos.station`. Any computer, laptop or tablet can be one. A manager adds it in Admin → Devices (**Add POS till**) and pairs it at `pos./pair` with the one-time code (ADR-056 rules). The token sits in the `mk-device` cookie of the pos host: HttpOnly, `SameSite=Strict`, `Path=/`, 400 days. The till pairing page refuses a Kitchen-display code, and the KDS pairing page refuses a till code. The code is used up either way.
- **The cashier's permissions, not the till's.** `private.pos_terminal(location)` checks the token: a till, active, of this location, with the previous hash accepted during the rotation grace. It records the till in the setting `makola.pos_terminal_id`, **not** `makola.device_id`, so `private.has_permission` keeps answering for the signed-in cashier. A till grants nothing by itself. A trigger stamps `orders.pos_device_id` (channels pos and phone) and `payments.collected_on_device_id`. Order events record the cashier as the actor, with the till as the device.
- **Where a till is required.** Placing a pos or phone order (`private.order_context`), and recording a counter payment unless the person is fulfillment staff at every outlet of the order, so the Kitchen's Take payment in Admin keeps working. The rule applies where `locations.require_registered_pos_terminal` is true (the default). The errors are `MAKOLA_DEVICE_UNAUTHORIZED` (no till, unknown, or another location's) and `MAKOLA_DEVICE_REVOKED`. On such an error the register shows "This device is not a till" or "This till was disconnected".
- **Kitchen and Store from the start (Q-14).** The Store outlet is `pos_enabled`, but the Store site stays closed until Phase 5. Store items are handed over at the counter (`counter_handover`, completed at once). A phone order cannot contain them *(since ADR-094 it can, as a pickup)*. A mixed sale is **one** order with one group per division (`1089-K`, `1089-S`). Each cashier sees only the outlets they may sell for, and the server refuses a crafted line for any other outlet.
- **The idle lock is enforced by the database.**
  - `private.staff_sessions.pos_active_at` records the last activity. After `private.pos_idle_minutes()` (10) without activity, every POS read and write raises `MAKOLA_POS_LOCKED`.
  - The register reports activity with `api.pos_touch`, at most once a minute, and locks itself with `api.pos_lock`.
  - Unlocking re-checks the cashier's own password: a throwaway sign-in of the same account, throttled like the sign-in page, then `api.pos_unlock` with the service role. Admin sessions never lock.
  - The cart stays in memory under the lock.
- **Reads.** `api.pos_register` returns the cashier, location, till state, outlets with their methods, open state and pickup slots, and what the cashier may do. `api.pos_catalogue` gives each outlet's offerings at that outlet's price, with stock, options and categories; a product sold by both divisions appears once per division. The other reads are `api.pos_find_customers`, `api.pos_orders` (today; your own, or everyone's with `orders.view.all`) and `api.pos_order`.
- **Voids (FR-P-21).** `api.pos_void_unpaid` needs `pos.order.void_unpaid` at every outlet of the order, a till and a reason.
  - It refuses an order that has a payment.
  - Open groups are cancelled as "Voided: <reason>" and their stock comes back; groups already completed stay.
  - The order's payment status becomes `voided`, and the void is audited as `order.voided`.
  - Manager approval on the cashier's till (M2.8) is not built: a supervisor signs in on the till to void.
- **Totals are the server's.**
  - The cart and checkout totals come from `api.quote_cart`.
  - Place Order sends the expected total and an idempotency key. A changed price asks the cashier to confirm the new total.
  - The key is kept after an unknown outcome, so a retry cannot send the order twice.
- **Weighed items are hidden** (unit variants only) until scale entry arrives with the Store in Phase 5. *(Replaced by ADR-088: the cashier types the weight.)*
- **Migrations.**
  - 0020 builds all of the above.
  - 0021 marks `order_context` and `quote_cart` volatile, because they now call the volatile till check.
  - 0022 fixes `pos_catalogue`'s category ids: `array_agg` over an array column builds a 2-D array.

**Consequences.**
- The order history, the unpaid list, payment and voids of M2.8 are built, but not M2.8's manager approval. *(Built by ADR-062.)*
- Printing moves to migration 0031 or later (0023 to 0026 went to the Kitchen display setup, ADR-059; 0027 to ADR-060; 0028 and 0029 to ADR-061; 0030 to ADR-062).
- Known gaps are listed in KNOWN_ISSUES R-45 to R-50.

## ADR-059 — Kitchen displays: Admin sets screens up, the screen shows the board

**Status: Accepted (2026-12-21, owner request).** The owner asked for a much simpler kitchen screen (columns of plain cards with small buttons) and for the setup the reference app has on its Kitchen Displays page: "the admin should be for config, not displaying screen, and the screen must exist separately".

**Decision.**
- **The board runs only on a paired screen** at `admin.…/kds` (device token, no staff sign-in). It stays on the admin host: a new subdomain would break ADR-040/042 and the "no Operations subdomain" rule, and the screen never shows Admin's chrome.
- **The staff-mode board in Admin is retired.** Migration 0024 removes the `admin.kitchen.kds` workspace; `/kitchen/kds` redirects to the setup page. `api.kds_board_staff` stays unused until the next KDS change.
- **Admin → Kitchen displays** (`/kitchen/displays`, menu Orders → Kitchen displays; the Devices permissions of `admin.location`):
  - displays listed by group with mode, layout, a Kiosk tag and status (Online, Offline, Waiting for code, Not paired);
  - **Add display**: name, screen mode, layout, orientation, start in full screen, kiosk mode and group, then the one-time code;
  - **Manage**: General (name, mode, group), Screen & access (status, kiosk, layout, orientation, full screen, chime, scheduled orders, Serve, ready minutes, pairing: new code, pair to a new screen, rotate, delete a screen never paired), Advanced (facts and Revoke with a reason);
  - **Revoked** list with search, and a **kiosk and tablet lock guide** (Guided Access, App pinning);
  - **Kitchen queue**: the orders the screens show; a manager hides a Ready ticket (or one 12+ hours in the kitchen) from the screens and restores it. Hiding never changes the order, and a hidden ticket returns by itself when its status changes;
  - ~~**Display groups** (rename, delete; screens become ungrouped). Groups only organise the list: every screen shows all Kitchen orders;~~ *(removed by ADR-063)*
  - **Kitchen settings** for the outlet: auto-accept online and POS orders, amber and red after N minutes, how early scheduled orders appear. Changing them needs `settings.edit` (the Kitchen manager); others see them read-only.
- **Settings per screen** (0023, 0025): mode `interactive` / `display` (display only removes `kds.transition` and `kds.complete`), layout `lanes` / `list`, orientation `auto` / `landscape` / `portrait`, `start_fullscreen`, `kiosk`, `group_id`.
- **The screen**: a top bar with the screen name, Board / List, Sync (seconds since the last good fetch) or Offline, Mute (local), Served history, full screen and the clock. Columns **Pending** (new and accepted) · **Preparing** · **Ready** with count badges; scheduled orders fold under "Scheduled later" in Pending. Cards: ticket label and a time badge (Just now / N min ago, amber and red from the Kitchen settings), order number and customer, channel, collection and payment in one line, the items in one bordered box, small buttons Accept / Start / Ready (green) / Serve / Undo. Display-only screens have no buttons. Portrait stacks the columns. Kiosk mode goes full screen on the start tap, blocks the long-press menu and pull-to-refresh, offers "Tap to return to full screen" and leaves full screen only after a 3-second hold.

**Consequences.**
- Migrations 0023 to 0026; printing moves to 0031 or later.
- The ticket timing is now minutes since the ticket reached the kitchen (Kitchen settings), not a percentage of the prep estimate. `late_warn_percent` and `late_alert_percent` stay in `kds_screens`, unused.
- The board stays on the rail grey of the POS (owner request of the same day) rather than the navy of the photo.
- Not built: station filters and Reprint (wait for stations and printing, R-51), alerts when an order is not acknowledged (R-52, built by ADR-061), revoking several screens at once, and adding a display with its settings in one transaction (R-53).

---

## ADR-060 — Admin sidebar by job with a division switch; landing by role; receiving without MFA

**Status: Accepted (owner request, 2026-12-21).** Amends ADR-050 §3 (sidebar groups) and §6 (landing). *(Numbered ADR-060 after two sessions both took 059 the same day; the applied migration 0027 still says ADR-059 in its header comment.)*

**Context.** The ADR-050 sidebar mixed two ways of grouping: by division (Business › Kitchen opened only Products) and by job (Orders, Resources). Devices were split across Orders (Kitchen displays), Resources (Devices) and Point of sale (POS devices). Orders sat under `/kitchen`, although one order may hold several divisions (ADR-007, ADR-057). The owner also asked how a cashier given one extra permission, such as receiving stock, would work: under ADR-050 any Admin access sent them to Admin at sign-in, and receipts were part of `inventory.adjust`, which needs MFA.

**Decision.**
1. **Groups by job.** Dashboard and Orders at the top; Catalogue (Products, Categories, Modifiers); Customers; Inventory; Finance; Devices (Kitchen displays, Printers and devices; the "POS terminals · Soon" item was removed on 2026-12-22, since tills are added on Printers and devices; *one Devices link since ADR-091*); Location (Opening hours, Pickup settings); Facilities (Assets, Maintenance); Administration (Settings, Notifications, Staff, Roles and permissions, Approvals, Audit log). The Business, Point of sale and Resources groups are gone. A group of one is a top-level link (`components/admin/admin-nav.ts`).
2. **Division switch.** A Kitchen / Store segmented control in the Admin top bar decides which division Orders and Catalogue show. *(Removed 2026-12-23: each page makes the choice itself, ADR-093.)* It appears only for staff who manage more than one division (`admin.kitchen`, `admin.store`). The division comes from the path, else the division last used, by the switch or by opening one of its pages (kept in the page, and in a plain preference cookie for the next load: `mk-admin-division`; not a session, holds only `kitchen` or `store`), else the first. A division without the page yet shows the module as "Soon". The switch is navigation only: each division's pages keep `requireWorkspace` and the database checks every row.
3. **Landing by role.** Sign-in lands on the first application the caller's **roles** open (Admin before POS). Access that comes only from an individual grant (`staff_permission_grants`) shows in the app switcher but never decides the landing, so a cashier with a receiving grant still lands on the register. `api.my_workspaces()` returns `via_role` per instance (migration 0027); the default workspace still wins when set.
4. **Continue, not Choose an app.** "Continue" on the sign-in page (already signed in) and on the two-step page (already verified) runs the same landing (`continueToLanding`). Choose an app stays a fallback, linked only from the 403 page.
5. **Receiving is its own permission.** `inventory.receive` (record deliveries against purchase orders; not sensitive, no MFA) is split from `inventory.adjust` (corrections, write-offs, count results; MFA). Division managers and platform admins hold both. A cashier can be granted `admin.access` + `inventory.receive` for one division and location, with a reason and an expiry, without an authenticator.

**Consequences.** Migration 0027 (`inventory.receive`, `private.workspace_instances_from`, `api.my_workspaces` with `via_role`); pgTAP `14_landing_and_receiving`; unit tests for the sidebar (`admin-nav.test.ts`) and the landing (`workspaces.test.ts`). The Receiving module itself, and the screen that gives grants (Staff, Roles and permissions), are still "Soon"; until then grants are added in the database.

## ADR-061 — Missed-order alerts, and Kitchen displays in tabs

**Status: Accepted (2026-12-21, owner request).** The owner asked for "the missed-order alert to staff" (R-52; the reference app emails chosen staff when an order is not acknowledged after N minutes) and said the Kitchen displays page "has too much text" and that they did not see Add display.

**Decision.**
- **Alert setting per Kitchen outlet:** `division_locations.kds_alert_minutes` (1 to 120; null is off, the default), and the recipients in `kitchen_alert_recipients` (outlet, staff member). Both are saved with the other Kitchen settings by `api.save_kitchen_settings` (now 8 arguments, `settings.edit`, audited).
- **Who can receive it:** active staff whose role assignment covers the outlet and who have a work email (`staff_members.contact_email`). An alert that is on needs at least one recipient. Staff email addresses are returned only to those who may change the setting.
- **Sending:** pg_cron runs `private.alert_missed_orders()` every minute. For each Kitchen group still `pending` (not accepted) for the alert time, and less than 12 hours old, it queues one `kitchen_missed_order` email per recipient in the notification outbox (ADR-053), with the dedupe key `kitchen_missed:<group>:<staff>`, so an order alerts each person once. `api.claim_notifications` withdraws an alert whose order was accepted before it was sent (0029).
- **The email** (notify-outbox `renderMissedOrder`): "Order N is waiting on the kitchen screens", how long it has waited, when it reached the kitchen, channel, customer name, pickup time, location and the items without prices. No customer contact details, no customer policy text.
- **Kitchen displays page** *(superseded by ADR-063: one list, no tabs)*: four tabs, **Displays · Queue · Groups · Settings**, with counts (Queue shows the orders not accepted in red). **Add display** is always in the page header; without `devices.manage` it is disabled and one line says "View only. A location manager adds and changes displays." Revoked displays and the kiosk guide moved to a ⋯ menu. The queue has a filter (On screens · Not accepted · Ready · Hidden), shows how long each ticket has waited and has one short note. Settings are grouped as Accepting orders, Ticket timers and Missed-order alert. Long hints were cut throughout.

**Consequences.**
- Migrations 0028 (the alert) and 0029 (withdrawing stale alerts); printing moves to 0031 or later (0030 is ADR-062).
- The dev seed gives kmanager and gmanager a work email (`@example.test`, caught by Mailpit) so the alert can be tried locally. Real staff need a contact email before they can be chosen.
- The Kitchen manager (`division_manager`) still only views displays: `devices.manage` covers every device of the location (printers, tills), so it stays with the location manager and platform admin. Changing that is an owner decision. (Decided in ADR-064: the Kitchen manager now manages the Kitchen's displays.)
- Not built: SMS or push alerts, and a second reminder for the same order.

## ADR-062 — Manager approval on the cashier's till

**Status: Accepted (2026-12-21, M2.8; FR-ID-08, SECURITY §12.6).** Until now a void or a cutoff override needed a supervisor signed in on the till (R-47). The M1.8 approval SQL (`api.create_approval`, `private.consume_approval`, password method) had no action using it.

**Decision.**
- **Who:** a cashier who lacks `pos.order.void_unpaid` or `pos.order.override_cutoff` at an outlet asks a manager who is at the till. The manager types their username and password on the cashier's screen. `api.create_approval` checks them without signing the manager in, refuses self-approval and an approver without the permission at the outlet, counts failures towards the approver's sign-in throttling, and stores a single-use approval valid for 2 minutes, bound to the action, target, outlet and the cashier's session. The password goes straight to the database and is never kept by the till.
- **Void:** `api.pos_void_unpaid(order, reason, approval)`. Without an approval it answers `MAKOLA_APPROVAL_REQUIRED`. The approval targets the order at one of its outlets; the approver must hold the permission at every outlet the cashier lacks it for. The void's order event reads "<reason> (approved by <name>)" and its audit row carries `approved_by`. On the till, **Void order** shows for every unpaid order; when the cashier cannot void alone, the dialog adds the manager's username and password and the button reads **Approve and void** (one step).
- **Cutoff override:** `place_order` and `quote_cart` take `cutoff_approvals` (outlet → approval), bound to the order's idempotency key (target `order_request`). The quote checks them without using them; `place_order` uses them after its idempotency check, so a retried request never needs a second approval, and a failed order rolls their use back. The `cutoff_overridden` event reads "Approved by <name>". On the till, past the last-order time, checkout shows **Manager approval**; once approved, "Approved by <name>" and the usual "kitchen confirmed" switch appear. A new idempotency key (after a price change or a refusal) drops the approval; an expired one is asked for again.
- **Not built:** approvals with an authenticator code. No approvable action on the till needs MFA yet (`orders.cancel.after_accept` and `payments.refund` are not on the till); `create_approval` still answers `MAKOLA_MFA_REQUIRED` for them. PIN approvals stay with Phase 6 (§12.7).

**Consequences.** Migration 0030 restates `order_options`, `resolve_cart`, `quote_cart` and `place_order` from 0009 and `pos_void_unpaid` from 0020 with only these edits; new `private.cutoff_approvals`; error code `APPROVAL_REQUIRED`. pgTAP `13_pos_register` (59); e2e `pos` (a Kitchen cashier's void with a wrong, then a right, supervisor password). R-47 closed. Printing moves to 0031 or later.

---

## ADR-063 — Kitchen displays, simplified: no groups, screen-wide settings in Kitchen settings, hiding on Orders

**Status: Accepted (2026-12-21, owner request).** Amends ADR-059 and ADR-061. The owner asked why Kitchen displays had groups and said the page "looks too complex"; they asked for the recommended simplification, then for settings that "feel simple", premium and clean, with a dark backdrop behind the side panel "just like a modal", a sticky Save and the Kitchen's pop-up confirmations.

**Context.** Display groups only sorted the screen list in Admin: every screen showed every Kitchen order (ADR-059). They cost a tab, a field and a move mode. The page had four tabs (Displays, Queue, Groups, Settings) and Manage had three more with about twelve settings, several of them the same for every screen.

**Decision.**
- **Groups are removed** (migration 0032): `kds_display_groups`, `kds_screens.group_id` and `api.list_kds_groups`, `save_kds_group`, `delete_kds_group`, `move_kds_screens` are dropped; `api.list_devices` no longer returns a group. If stations come (R-51), they will decide what a screen shows; groups never did.
- **Screen-wide settings move to the Kitchen** (0032): the new-order chime, showing scheduled orders and how long Ready orders stay are `division_locations.kds_sound_on_new`, `kds_show_upcoming` and `kds_ready_visible_minutes`, copied from each outlet's most recently changed live screen. `api.kds_board` takes them from the outlet; `api.kitchen_settings` returns them and `api.save_kitchen_settings` takes them (now 11 arguments, `settings.edit`). The three `kds_screens` columns stay, unused, like `late_warn_percent`.
- **One page:** the list of screens (name opens Manage; a ⋮ menu with Manage and, while unpaired, New code), "n of m online", a "Revoked displays (n)" link under the list, and two header buttons: **Kitchen settings** and **Add display**. No tabs. View-only staff see a notice naming who can change displays.
- **Add display:** name, **What it can do** (a two-half toggle: Interactive · Display only), orientation with its pictures, and **More options** (layout, full screen, kiosk) folded. No explanation lines.
- **Manage:** one form, no tabs: Display (name, what it can do, Serve), Screen (layout, orientation, full screen, kiosk, a "Lock the tablet" link), Pairing, a folded Details, then Revoke. **Save changes** and **Save settings** sit in the panel's fixed footer.
- **The panel** opens on the right; the rest of the screen darkens behind a backdrop (`--a-overlay`), and a click on it, Escape or × closes the panel.
- **Hiding a ticket from the screens moves to Orders:** "Hide from kitchen screens" and "Show on kitchen screens" in the order's ⋮ menu, for staff with `devices.manage` at the location (the database checks it as before); a hidden ticket shows a small eye-off mark beside its status.
- **Confirmations** ("Kitchen settings saved.", "… was saved.") are the Kitchen page's pop-up card at the bottom of the screen, fading in and out (`useAdminFlash`), on Kitchen displays and Products. Problems inside a panel stay in the panel.

**Consequences.**
- Migration 0032; printing moves to 0034 or later (0033 is ADR-064).
- `api.kitchen_queue`, `hide_kds_group` and `restore_kds_group` are unchanged; Admin's Orders page calls `kitchen_queue` for the state of each ticket.
- The device dialog on Printers and devices no longer edits the three screen-wide settings.
- **Revoked devices stay on record** (orders, payments, order history and the audit log point to them; only a never-paired screen can be deleted). Kitchen displays and Printers and devices list those revoked in the last 30 days; older ones are counted and found by search.
- `pnpm db:clean-test` (local only, dry run unless `--apply`) removes what the end-to-end tests leave: `@example.test` orders and devices named with a run stamp, with everything that depends on them, then the test customers with no orders left (`@example.test` or staff sign-in addresses) and their `@example.test` sign-in accounts (never a staff member's; added 2026-12-22); stock movements are given back to stock on hand; the audit log is kept.

**Addendum (2026-12-22, owner decision: "Yes, do it"; *superseded by ADR-091: one Devices page*).** Kitchen displays is the only place to add and manage Kitchen screens. Printers and devices (`/location`) lost its "Add Kitchen display" button, its screen-settings dialog and its Kitchen display rows; it lists POS tills (and later printers and the Local Bridge). The link across to Kitchen displays was removed the same day at the owner's request. Both pages still read the same `public.devices` records and call the same device functions; nothing in the database changed.

## ADR-064 — Kitchen managers manage the Kitchen's displays

**Status: Accepted (2026-12-21, owner decision).** Amends ADR-061 and ADR-063. Asked whether the Kitchen manager should add and change Kitchen displays, the owner answered "yes, let kitchen managers manage kitchen displays".

**Context.** Every change to a display needed `devices.manage`, which covers every device of a location (Kitchen displays, POS tills, and later printers and the Local Bridge). Only the location manager and the platform admin held it, so the Kitchen manager saw Kitchen displays read-only. Giving the division manager `devices.manage` would also have given a Kitchen manager the Store's tills at a shared location, which the access rules forbid (a Kitchen role never reaches Store or POS).

**Decision.**
- A new permission, **`displays.manage`** (outlet scope, sensitive, needs two-step verification like `devices.manage`): add, pair, set up, rename, revoke and delete the Kitchen displays of an outlet, rotate their tokens, and hide tickets from those screens or put them back.
- Granted to `division_manager` and `platform_admin`. A Kitchen manager holds it at the Kitchen's outlets only; a Store manager's copy covers no Kitchen screen.
- `private.require_display_manager(location, outlet, kind)` replaces `require_device_manager` in the ten device functions: `devices.manage` at the location still passes for any device; `displays.manage` passes only for a `kds_display` whose outlet the caller holds it at, and the outlet must belong to the location.
- `devices.manage` itself is unchanged: tills, printers and the bridge stay with the location manager and the platform admin. Printers and devices (`/location`) stays read-only for the Kitchen manager.
- Admin: Kitchen displays enables Add display and Manage, and Orders shows "Hide from kitchen screens", for `devices.manage` at the location or `displays.manage` at its Kitchen outlet.

**Consequences.**
- Migration 0033 (`0033_kitchen_manager_displays.sql`); printing moves to 0036 or later (0034 is ADR-065, 0035 ADR-066).
- The Kitchen manager signs in with two-step verification to change displays (they already needed it for refunds).
- Tests: `12_devices_kds.test.sql` (100): MFA, no Store outlet, no other kind of device, add, rename, kiosk, restore a ticket, the Store manager refused, delete.

---

## ADR-065 — A photo for each size

**Status: Accepted (2026-12-21, owner request).** The owner sells some dishes as a bowl and as a pan and asked whether sizes can have their own pictures. *(Migration 0034's header says ADR-064: another session took that number the same day.)*

**Decision.**
- **Optional:** `product_images.variant_id` (0034) links a photo to one of the product's sizes (a trigger checks the size belongs to the product). A size without its own photo shows the product's photo; the newest photo of a size is the one shown.
- **The product's photo never comes from a size photo:** the offering's chosen photo, else the product's first photo without a size.
- `api.add_product_image` takes an optional `p_variant_id`; `sellable_items` gains a last column, `variant_image_path`.
- **Admin:** with two or more sizes, each size row starts with a 38px photo square (dashed when empty, the photo when set); a click picks a file (JPG, PNG, WebP, 4 MB), saved with the product. The main photo tile is unchanged.
- **Kitchen menu:** the dish card shows the product's photo; in the dish dialog, choosing a size shows that size's photo, if it has one.

**Consequences.** Not built: removing a size photo without replacing it, and size photos on the Store's product page (the Store is not open yet). The POS register keeps the product's photo.

---

## ADR-066 — Outlet settings in Admin: Opening hours and Ordering

**Status: Accepted (2026-12-21, roadmap M3.1; FR-M-13, FR-S-06).** Builds on ADR-033 (operating status apart from channels), ADR-052 (collection deadline) and ADR-063 (Kitchen settings).

**Context.** Every outlet setting had a column since 0002, but only SQL could change it. The Kitchen manager needs to set the hours, close for a holiday, pause online orders in a rush and tune the prep estimate without a developer.

**Decision.**
- **Two Admin pages** under Location, for the Kitchen: **Opening hours** (`/kitchen/hours`: the week, Monday first, up to three opening times a day, and special days that replace the week on one date) and **Ordering** (`/kitchen/ordering`: pause, where the Kitchen sells, timing, payment and handover). "Pickup settings" in the sidebar becomes "Ordering". The Store gets its pages in Phase 5.
- **API** (migration 0035): `api.outlet_settings` (read with `settings.view` or `orders.view` at the outlet, so Kitchen staff see the hours read-only), `api.save_outlet_ordering`, `api.save_outlet_hours` (the week replaced as a whole), `api.save_special_day`, `api.delete_special_day`, `api.pause_online_ordering` (5 minutes to 12 hours, or until reopened) and `api.resume_online_ordering`. Every change needs `settings.edit` at the outlet (two-step verification) and is audited (`outlet.*`).
- **Hours:** "HH:MM"; a close of 00:00 means midnight; hours past midnight go on the next day (no overnight ranges); overlaps are refused. A special day is closed or has its own times, from today to a year ahead.
- **Pause** stops online orders only; the till keeps selling (ADR-033). "Until I reopen" is stored as `infinity`.
- **Ordering** sets online ordering and POS on or off, guest checkout, the prep estimate, last orders before closing, the customer's cancel window, how long a ready order waits, payment before handover and the till's methods (pickup, counter handover).
- **Not here:** delivery and its fees wait for Q-03 (pickup only at K1); auto-accept stays in Kitchen settings (ADR-063; *moved to the Ordering page by ADR-077*); prep stations come with stations (R-51).
- **Pausing needs the manager** (`settings.edit`), not kitchen staff. Letting staff pause in a rush would be a new permission; that is an owner decision. (Decided in ADR-069: Kitchen staff pause and reopen.)
- The shared `Menu` opens upwards when there is no room below its trigger (a row near the bottom of the window).

**Consequences.**
- Migration 0035; printing moves to 0036 or later.
- Changes reach the storefront at once: checkout reads `api.pickup_times` on every request; the menu pages revalidate every 60 seconds.
- Tests: `15_outlet_settings.test.sql` (52), `outlet-settings.test.ts`, `e2e/admin-settings.spec.ts` (project `settings`, after `auth`: both enrol kmanager in two-step sign-in).

---

## ADR-067 — Options & extras

**Status: Accepted (2026-12-21, owner request).** The owner asked for extras on dishes, as in the reference app's "Options & Extras". The tables (0004), ordering with option snapshots, the kitchen screens and the dish dialog already handled choice groups; only a way to manage them was missing (the sidebar's "Modifiers" said Soon). The dish dialog was also made smaller for dishes with less to choose (owner request the same day).

**Decision.**
- **Database** (0036; 0037 and 0038 only fix types the schema linter rejected; their header comments say ADR-066, which another session took the same day): `api.save_modifier_group(p)` creates or updates a group and replaces its options (left-out options are archived, never deleted); `api.archive_modifier_group(id)` archives a group and takes it off every dish; `api.set_modifier_option_available(id, on)` switches one option off when it runs out. Permissions as for products: `catalogue.edit` at every outlet of the division; `catalogue.price` (with two-step verification) when an extra price is set or changed; `catalogue.archive` to archive; `catalogue.availability` to switch an option. All audited. Attaching groups to a dish stays `save_offering`'s `modifier_group_ids`.
- **Admin → Catalogue → Options & extras** (`/kitchen/options`, replaces "Modifiers"): the products page's card and table (Group, Options with their extra prices, Rule such as "Pick 1" or "Up to 3", Used on n dishes, ⋮ Edit / Archive…), **New group**, and one dialog: Name; Customers pick **One / Several** (Up to n) and **Required**; option rows with name, extra price ("Included" when empty) and an On switch; Add option. Staff with only `catalogue.availability` see the switches, which save at once.
- **Product editor → Options & extras card:** tick the groups this dish offers (ticked ones first, in the order ticked), with a link to manage them.
- **Kitchen dish dialog:** an option switched off shows as **Sold out** and cannot be chosen (ordering refuses it too). The price under the dish name is gone; size and short single choices are one-line cards (name left, price right; one per row on phones); the dialog is 940 × 520 at most, 840 × 440 with one short choice and 760 × 380 with none.

**Consequences.** Not built: options per size or per outlet, option photos, setting a default (preselected) option in Admin (defaults set earlier are kept), and reordering groups within a dish beyond the order ticked.

---

## ADR-068 — Categories in Admin

**Status: Accepted (2026-12-21, owner request).** "The categories should be opened now": the sidebar's Categories said Soon, and categories could only be changed in the database.

**Decision.**
- **Database** (0039): `api.save_category(p)` creates or updates a category (name unique in the division, an icon name, shown or hidden); `api.reorder_categories(division, ids)` sets the menu's order; `api.archive_category(id)` archives one and takes it off its products (the products stay). `catalogue.edit` at every outlet of the division; `catalogue.archive` (two-step verification) to archive. All audited.
- **The slug never changes:** it is made from the name when a category is created (with -2, -3 if taken), so the landing page's tiles and the menu's #anchors keep working after a rename.
- **Admin → Catalogue → Categories** (`/kitchen/categories`): the products page's card; rows in menu order with up and down arrows, the icon beside the name, the product count (archived products left out), an **On the menu** switch that saves at once, and ⋮ Edit / Archive…. **New category** opens one dialog: Name, an icon picker (26 food icons, the same list the menu draws), Show on the menu.
- The menu's icon list (`components/kitchen/CategoryIcon.tsx`) grows from 10 to 26 icons and is the one list both sides use.

**Consequences.** Not built: sub-categories (the table has `parent_id`), Store categories (the Store is not open), drag to reorder, and a category photo.

---

## ADR-069 — Kitchen staff pause online orders

**Status: Accepted (2026-12-21, owner decision).** Amends ADR-066. Asked whether Kitchen staff should pause online orders in a rush, the owner answered "yes, let kitchen staff pause online orders".

**Decision.**
- A new outlet permission, **`orders.pause_online`** (not sensitive, no two-step verification: it stops only the website, and the till keeps selling, ADR-033), for `division_staff`, `division_manager` and `platform_admin`.
- `api.pause_online_ordering` and `api.resume_online_ordering` accept it or `settings.edit` at the outlet (`private.require_online_pauser`). Every pause and reopening stays audited with who did it.
- `api.outlet_settings` returns `can_pause`. On Ordering, Kitchen staff see the page read-only ("View only, except pausing online orders") with **Pause online orders** and **Reopen now**.
- Everything else on Ordering and Opening hours stays with `settings.edit` (the manager, with two-step verification).

**Consequences.** Migration 0040 (`0040_staff_pause_online.sql`). Tests: `15_outlet_settings.test.sql` (55: staff pause and reopen, Store staff refused), `e2e/admin-settings.spec.ts`.

---

## ADR-070 — Delivery fees by distance, built now and switched on with online payment

**Status: Accepted (2026-12-21, owner answers to Q-03).** The owner chose: build delivery now but keep it off; drivers not decided yet (build for the Kitchen's own staff first); the delivery area by **distance from the Kitchen, in a straight line**; **fees by distance**, with tiers the owner sets; delivery orders **paid online only**, so delivery waits for online card payment (M3.6); the map service that turns addresses into points is **to be decided later**.

**Decision.**
- **Built now** (migration 0041): `division_locations.delivery_origin_latitude` / `_longitude` (where deliveries start); `delivery_fee_tiers` ("up to N miles costs F", up to ten per outlet, 50 miles at most; beyond the last tier, no delivery; no tiers, no delivery); `private.delivery_quote` (haversine miles from the origin, the first tier that covers them); `private.resolve_cart` prices a delivery group with it instead of the flat `delivery_fee_cents` (now unused); `price_cart` still applies the minimum order and the free-from amount; `api.save_delivery_settings`, read back in `api.outlet_settings` → `delivery`.
- **Addresses get a map point** (`customer_addresses.latitude`, `longitude`, `geocoded_at`) that **only the server sets**: customers have no column grant on them, and editing the address clears them (trigger), so a moved address is never priced at the old distance. An address without a point cannot be delivered to.
- **Admin → Ordering → Delivery**: the starting point (latitude, longitude, pasted from a map), the distances and fees, the minimum order and "Free delivery from"; a badge "Off until online payment". The manager saves it with the rest of the page (`settings.edit`, audited as `outlet.delivery_saved`).
- **Nothing turns delivery on**: no API sets `delivery_enabled`. Turning it on comes with M3.6.
- **Not built yet:** the map lookup (service not chosen), the checkout's delivery step and address entry, the delivery fee shown to customers, the "Out for delivery" handling on the order screens, and drivers. Taxing the fee waits for Q-04 (`price_cart` refuses taxable delivery fees).

**Consequences.** Migration 0041. Tests: `15_outlet_settings.test.sql` (69: validation, read-back, audit, the fee at 2, 5 and 9.9 miles, outside the area, the map point not writable by customers and cleared on edit, a delivery cart priced by distance), `outlet-settings.test.ts`, `e2e/admin-settings.spec.ts` (6).

---

## ADR-071 — Admin navigation without page reloads

**Status: Accepted (2026-12-21, owner request).** "Why does clicking Products refresh the page, and why does the sidebar fully refresh?" The sidebar items and the product and order links were plain `<a href>` links, so every click reloaded the whole page; and every page drew its own copy of the top bar and sidebar (`AdminShell`), so even a client-side change rebuilt them.

**Decision.**
- **One frame for the whole console:** `AdminFrame` (top bar and sidebar) is drawn once by `app/admin/(console)/layout.tsx`, the route group holding the dashboard, `/kitchen/*`, `/location`, `/platform` and `/store` (URLs unchanged). Sign-in, MFA, "Choose an app" and the paired kitchen screen (`/kds`) stay outside it, without the frame. Moving between pages of a section changes only the content: the sidebar keeps its open groups and scroll, and the account menu its place. The layout only needs a signed-in staff member; every page still calls `requireWorkspace` and the database checks every row.
- **`AdminShell` is now the page's content wrapper:** `canvas` gives it the grey page behind white cards (the frame's main area takes the grey when the page asks for it). The top bar's product search shows on the dashboard only.
- **App links** (Next.js `Link`, preloaded) in the sidebar, the brand, the Kitchen / Store switch, the product names and the order numbers. Loading screens (`loading.tsx`) appear inside the frame, never in place of it.

**Consequences.** Moving between any Admin pages, sections included, keeps the same frame (first built per section, then moved into one route group the same day once no other work was editing those folders). New console pages go under `app/admin/(console)/`.

---

## ADR-072 — Customers in Admin: every customer listed, shared notes, a block on online orders, guest history joined on confirmation

**Status: Accepted (2026-12-21, owner answers for M3.2).** The owner chose: a block stops **online orders only** (the till still serves the customer, who pays there); anyone with Customers access sees **every customer**; staff notes are **shared by all divisions**; and guest orders that join an account **appear in the customer's own "My orders"**.

**Decision.**
- **Admin → Customers** (`/customers` since 2026-12-22, shown under both divisions; first built at `/kitchen/customers` in the Kitchen workspace): every customer, newest activity first, 50 a page, searched by name, email or phone on the server, with a Blocked filter. Guest records that joined an account are not listed on their own. A customer page shows contact, the customer's **orders at the caller's own outlets only** (orders.view, as everywhere since ADR-036: a Kitchen manager never sees Store orders here), a summary (orders, spent, "Not collected" count), shared staff notes and the block. `api.staff_customers` and `api.staff_customer` need `customers.view` at any outlet; `api.block_customer`, `api.unblock_customer`, `api.add_customer_note`, `api.delete_customer_note` need `customers.manage` (MFA). All four changes are audited.
- **Notes** live in `customer_notes` (1–500 characters, author, time). No grant to `anon` or `authenticated`: only the API reads or writes them, so a customer never sees them.
- **A block stops online orders only.** One trigger on `orders` (`private.reject_blocked_online_order`) refuses an online order when the customer, the account a guest record joined, **or any blocked customer with the order's email** is blocked, so a blocked account cannot check out as a guest. `private.order_context` now checks a block only for online orders, so the till serves a blocked customer. The checkout says "We can't take online orders for these details. Please order at the counter." No automatic blocking and no risk score (the owner's brief).
- **Guest history joins the account (FR-C-43)** when the account's email is **confirmed** (at sign-up, by the confirmation link or by Google): a trigger on `auth.users` marks the guest records with that email `merged_into_id = account`, and a later guest order with a confirmed account's email joins it at once. `orders.customer_id` stays immutable (an order keeps who placed it); `private.my_customer_ids()` (the account and the guest records joined to it) is used by "My orders", "My order", cancellation and the `orders` read policy. A block on a joined guest record carries over to the account, so signing up does not lift it. Staff accounts are never customers, so they never join anything.

**Consequences.** Migration 0042 (restates `private.order_context`, `api.order_detail`, `api.my_orders`, `private.my_order_id` from their live definitions). Linking relies on email confirmation being on, as it is in staging and production (DOMAIN §5, FR-C-40); the local stack confirms at once (R-56). Merging two accounts, editing a customer's contact details and the Store's Customers page (Phase 5) are not built. Tests: `18_customers_admin.test.sql` (60), `customers.test.ts`, `e2e/admin-customers.spec.ts` (4).

---


**Addendum (2026-12-21).** Migration 0047 adds a Type filter: `api.staff_customers` takes `p_kind` (`account`, `guest`, `till`, `partner`, the types Admin shows: an account first, otherwise how the record began). The old three-argument function is dropped so there is one signature. pgTAP `23_customer_type_filter` (7).
## ADR-073 — Staff and roles: only the admin manages staff; temporary passwords shown once; suspend and deactivate

**Status: Accepted (2026-12-21, owner answers for M3.3).** The owner chose: a **generated temporary password, shown once** to the admin; **role management is solely for the admin**, and Kitchen managers see their staff **view only**; **custom roles later**; leavers are **suspended (reversible) or deactivated (final)**. Amends SECURITY §4 (division managers no longer hold `staff.manage`) and FR-M-11 (managers do not invite).

**Decision.**
- **Who.** Every change needs `staff.manage` held **everywhere** (all divisions, all locations) with two-step verification: in practice `platform_admin` (`private.require_staff_admin()`). Migration 0043 removes `staff.manage` from `division_manager`. `staff.view` (division managers) lists the employees of the outlets where the caller holds it; the admin sees everyone. Nobody changes their own access, and the last active admin cannot be suspended, deactivated or lose the admin role.
- **Admin → Staff** (`/staff`; first built at `/kitchen/staff`, see the addendum below): a list with search and a status filter; **Invite staff** (name, username, first role); an employee page with Roles (add, remove), Extra permissions (individual grants with a reason and an optional end date), Account, the app that opens after sign-in (the default workspace, now admin only), and Access (Reset password, Suspend or Reactivate, Deactivate). Kitchen managers see the same pages without the controls ("View only").
- **Invitations.** `api.check_new_staff` validates the username (3–32 of `a-z 0-9 . _ -`), name and roles (system roles only, scope rules per role). The server then creates the sign-in account with the secret key (`createStaffAuthUser`: the synthetic address `{staff id}@staff-login.<root>`, `account_type = staff`, confirmed, a 12-character temporary password from a look-alike-free alphabet), and `api.create_staff_member`, called with the admin's own session, checks that account and adds the employee as `invited` with `must_change_password`. If that fails, the unused account is deleted. The password is shown once, never stored or emailed.
- **First sign-in.** While `must_change_password` is set, `private.my_grants()` returns nothing and every staff page redirects to **Choose your password** (before two-step setup). The new password (10–72 characters, not the username, not one repeated character) is set **through the employee's own session** (`auth.updateUser`), which keeps that session and ends any other; the secret-key update would sign them out too. `api.staff_password_changed` (service role only) then clears the flag and makes an invited employee active.
- **Reset password.** `api.begin_staff_password_reset` sets `must_change_password` and ends every session family; the server sets a new temporary password, shown once.
- **Suspend and deactivate.** `api.set_staff_status` ends every session family. Suspension is reversible (Reactivate). Deactivation is final: it revokes every role and grant and clears the default app; the username stays reserved and history is kept. Both answer a sign-in like a wrong password.
- **Audit.** `staff.invited`, `staff.renamed`, `staff.role_assigned`, `staff.role_revoked`, `staff.permission_granted`, `staff.permission_revoked`, `staff.password_reset`, `staff.password_changed`, `staff.suspended`, `staff.reactivated`, `staff.deactivated`, `staff.default_workspace_set`.

**Consequences.** Migration 0043 (restates `private.my_grants` and `api.set_default_workspace`; `must_change_password` defaults to false so seeded and test staff are unaffected). The hosted project must keep `secure_password_change` off, or the first-sign-in change would ask for an emailed nonce staff cannot receive (R-57). One admin is a single point for resets; keep a second admin account (R-58). Custom roles and the Roles and permissions page come later (FR-A-03). Tests: `19_staff_management.test.sql` (67), `06_staff_identity` updated (89), `staff.test.ts`, `password.test.ts`, `e2e/admin-staff.spec.ts` (6).

---


**Addendum (2026-12-22): staff are never customers.** The sign-in service inserts the auth user before it sets `account_type: staff`, so each invitation also made a customer row with the synthetic `{staff_member_id}@staff-login.<root>` address. Migration 0048 recognises a staff account by that address as well as by `account_type` (`private.is_staff_auth_user`) in the sign-up and email-confirmed triggers, removes an empty customer row when an account becomes staff, and deletes the rows already made (only those with no orders, notes or merged records). pgTAP `24_staff_not_customers` (7); the invite e2e checks no customer row exists.

**Addendum (2026-12-22, owner).** Staff is one page for the location, not a Kitchen page: it moved from `/kitchen/staff` to `/staff` and shows in the sidebar under whichever division is chosen (Kitchen or Store), instead of "Soon" under the Store. People hold roles across divisions, so a per-division list would split them. The page admits `admin.kitchen` or `admin.store`; who sees which employees is still decided by the database (`staff.view` per outlet, the admin everywhere). The sidebar gains `everyDivision` for modules like this, and the division switch keeps such a page open.

**Addendum (2026-12-22, owner).** Customers follows the same rule (ADR-072 already lists every customer and shares notes across divisions): it moved from `/kitchen/customers` to `/customers`, admits `admin.kitchen` or `admin.store`, and shows under either division. The order history on a customer's page is unchanged: the caller's own outlets only, decided by the database.

## ADR-074 — Online card payments: built ready, switched off per outlet, one event function, a refund queue

**Status: Accepted (2026-12-21, M3.6; FR-C-21, Q-02 still open).** The owner asked for card payment built and tested in Stripe test mode and kept off until the Stripe account is verified. Pay at pickup stays available and stays the default. Refunds from the order page: Kitchen managers and the admin (`payments.refund`, owner answer). The reference app had four payment defects (KNOWN_ISSUES §6, R-59 to R-62); each is designed out below and has a test.

**Decision.**
- **Switch.** Per outlet: `division_locations.card_payments_enabled` (default off) and `card_payment_minutes` (time to pay, default 30, 10–120), saved by `api.save_card_payments` (`settings.edit` + MFA, audited). Admin → Ordering → **Card payment**. Turning it on is refused while the server has no valid Stripe configuration, and by the database while the payments job has no Vault secrets (so it cannot be on without the job that expires payments). Checkout offers **Pay now** only when the outlet has it on, the server is configured and the total is at least $0.50 (Stripe's minimum); otherwise only **Pay at pickup**. Turning it on is a setting plus keys in the environment, never a code change.
- **Test or live is decided by the keys only.** `sk_test_` / `pk_test_` is test mode. `sk_live_` needs `MAKOLA_PAYMENTS_LIVE=true`, and that flag refuses test keys; the publishable key must be in the same mode. Each payment records the mode of its PaymentIntent (`payments.livemode`), and an event whose mode differs from the server's or the payment's is rejected (`apps/web/src/lib/payments/config.ts`).
- **Placing.** `api.place_order` takes `payment: "card"`. The order is placed as usual (prices from the database), its groups are `held` with `awaiting_payment`, and a `card_online` payment is created as `pending` with `expires_at`. Nothing reaches the Kitchen: no confirmation email and no print or KDS signal until it is paid, and `orders.pay_online` hides the order from the KDS and the Orders board until `paid_online_at` is set. The customer is sent to **Pay** (`/orders/<ref>/pay`), inside the storefront shell, where the server creates the PaymentIntent for the payment's database amount (Stripe idempotency key from the payment id; metadata carries order and payment ids) and records it with `api.attach_payment_intent` (amount, currency and mode checked against the payment, set once). The browser gets only the client secret and the publishable key. The Payment Element shows cards, Apple Pay and Google Pay (`allow_redirects: never`); a declined card shows Stripe's message and the customer can try again on the same intent.
- **One event function.** `POST /api/webhooks/stripe` reads the raw body (≤ 256 KB), verifies the signature, translates the event (`stripe-events.ts`, unit-tested) and calls `api.apply_payment_event` through `packages/database/src/admin.ts`. The function records the event once (`payment_events`, unique by provider event id; a replay returns `duplicate` and changes nothing), then checks the PaymentIntent, order, amount, currency and mode against the payment (`rejected` otherwise). Paid: the payment succeeds, card brand and last 4 are kept, the hold is released (to `scheduled` if the pickup time is still ahead), and the confirmation email, `on_payment` and `on_release` print routing and KDS signals follow. The same function applies what the server sees when it asks Stripe directly (the order page on return, the payments job), under ids of the form `sync:<intent>:<status>`.
- **Out of order.** Each payment keeps the provider's state and the event time it came from. `succeeded` and `canceled` are final; a `payment_failed` or `requires_payment_method` older than the stored state never replaces `processing` or `succeeded`.
- **Expiry (defect B).** pg_cron runs `payments_sweep` every minute; it calls `POST /api/payments/sweep` (shared secret, Vault `payments_sweep_url`, `payments_sweep_secret`, optional `payments_sweep_host`) only when work is due. The route claims work with `api.claim_payment_work` and asks Stripe first: paid → applied (released); processing → checked again later; otherwise the intent is cancelled at Stripe and the order is cancelled as "Payment not completed" (stock returned, nothing owed). A payment cancelled in the database while its intent is still open at Stripe (customer cancel, staff cancel) is cancelled at Stripe too. Each run is recorded, and Admin warns when card payment is on and the job has not run for five minutes.
- **Refunds as a queue (defect A).** `refunds` is a ledger: `requested → sent → succeeded | failed | canceled`. Each refund has its own Stripe idempotency key. A late payment (success after expiry or cancellation) records `refund_required` and queues a full refund in the same transaction as the event, so a failed Stripe call can never lose it. The sweep sends requested refunds and retries failures with backoff, using the same idempotency key; after a day it first looks the refund up at Stripe by its metadata before sending again. Refunds that failed at Stripe or keep failing are shown on the order page and in a banner on Orders.
- **Partial refunds (defect C).** Every refund Stripe reports (`refund.created`, `refund.updated`, `refund.failed`, `charge.refund.updated`), including ones made in Stripe's dashboard, is recorded once by its id. The refunded total is the sum of succeeded refunds and is checked against the payment (never more than paid; no stored counter, ADR-044). A staff refund covers what remains: `api.request_refund` (`payments.refund` at every outlet of the order, MFA, a TOTP verified within the last five minutes, a reason; audited as `payment.refund_requested`). Item-level refunds (`refund_items`) come after the launch.
- **Chargebacks.** `charge.dispute.*` events are kept in `payment_disputes`. A new dispute emails the Kitchen's alert list (`payment_dispute`) and shows on the order page and the Orders banner.
- **Counter payments** refuse an order that is waiting for an online payment, so it cannot be paid twice.
- **Sync-ready (L2, ADR-044).** New tables use UUID keys and no counters; the refunded total is derived from the ledger. Online card payments, their events, refunds and disputes are cloud-owned: Stripe talks only to the cloud. Retry and lease state lives in cloud-only tables in `private` (`card_payment_checks`, `refund_attempts`), not on the replicated rows.

**Alternatives.** Creating the order only after payment: rejected, because the price, stock and number would have to be held outside the order core. A Supabase Edge Function for the Stripe calls: rejected, because RLS-bypassing database access goes only through `admin.ts` in the web server. Card details or client secrets stored in the database: not needed and not done.

**Consequences.** Migration 0044. `stripe`, `@stripe/stripe-js` and `@stripe/react-stripe-js` in `apps/web`. Server environment: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `PAYMENTS_SWEEP_SECRET`, `MAKOLA_PAYMENTS_LIVE`. Local development: `pnpm payments:dev` sets the Vault secrets and the local-only values, and `pnpm stripe:forward` delivers Stripe's test events, signed like Stripe's (no Stripe CLI). Error codes `STEP_UP_REQUIRED` and `NOT_CONFIGURED`. A `payment_dispute` email template in `notify-outbox`. Tests: pgTAP `20_online_payments` (78), unit tests for event translation and keys, and `e2e/checkout-payments.spec.ts` (Stripe test mode; skipped without test keys). Delivery (ADR-070) can now be switched on with card payment once a map service is chosen.

## ADR-075 — Business details: the location's contact, address and time zone beside the opening hours

**Status: Accepted (owner request, 2026-12-21).**

**Context.** The owner wants the opening hours page to also hold the business settings: phone, email, address, time zone and currency, with as little text as possible. Phone, address and time zone were already on `locations` (seeded, never editable in Admin); there was no email. One location serves every division there (Kitchen and Store), while opening hours belong to one outlet.

**Decision.**
- **One page, "Business"** (Admin → Location → Business, `/kitchen/hours`; first called "Business details", renamed at the owner's request on 2026-12-21): the Kitchen's opening hours, special days and **Time zone and currency** (one row) on the left; **Contact** (phone, email) and **Address** in a 360px aside on the right; one **Save changes** for both. Same frame as Orders (grey canvas, compact title). Day rows are one line each: the switch, the times, a **+** to add hours.
- **Migration 0045:** `locations.contact_email`; `api.location_details` (anyone who may view the outlet's settings) and `api.save_location_details` (validated: E.164 phone, email, street, city, two-letter state, 5-digit ZIP, a US time zone from `private.us_time_zones()`; audited as `location.details_saved`).
- **Who changes them:** settings.edit at **every active outlet of the location** (`private.can_edit_location`), so the admin, or someone managing both the Kitchen and the Store there, with two-step verification. A Kitchen-only manager sees the details read-only, as they are shared with the Store. (The migration's header comment says "a location manager"; the `location_manager` role has no settings permissions, so in practice it is the admin or a manager of every division.)
- **Currency** stays US dollars per outlet: shown, not editable.

**Consequences.** Changing the time zone moves how opening hours and daily order numbers are read; it is audited and limited to US zones. Country stays US. Tests: pgTAP `21_location_details` (16), and the e2e hours test checks the Kitchen manager's read-only details.

**Amended by ADR-081 (2026-12-22):** the Business page also holds the **Sales tax** card (0060). It is stricter than the rest of the page: platform-wide `platform.manage` with the authenticator code, so the admin only; everyone else does not see it.

## ADR-076 — The sync-ready schema (L2): an owner on every row, UUIDv7 ids, order numbers by origin, the 86 switch at the site

**Status: Accepted (owner decision 2026-12-21: L2 lands before launch, after M3.6 and before M3.8). Implements ADR-044 to ADR-046; amends ADR-025.**

**Context.** ADR-045 needs three things on every site-owned record: an owner, an id made where the record is made, and order numbers that two disconnected writers can never both issue. Adding them after K1 would mean migrating live data, so L2 is built before production data exists. No synchronization is built yet (L3), and the cloud works as before.

**Decision (migration 0046).**
- **Ids.** `public.uuid_v7()` (RFC 9562 version 7; invoker rights, because it is a column default) is now the default of every single-column uuid primary key in `public` and `private`. Existing rows keep their ids.
- **Which deployment this is.** `private.deployment` holds one row; `site_id` null means the cloud. The cloud and every site run the same migrations, and a site sets its row when it is provisioned (L4). `public.sites` and the `site_server` device kind identify sites.
- **Every public table is classified** in `sync.ownership_rules`:
  - `site`, owned per row: orders, groups, items, modifiers, order events, payments, refunds, inventory movements, devices, KDS screens and hidden groups, approvals, audit logs, `outlet_availability`, `stock_allocations`;
  - `cloud`: the catalogue, prices, hours, settings, staff, customers, disputes, sites, review flags;
  - `cloud_only`, never replicated: `notification_outbox` and `payment_events` (email and Stripe talk only to the cloud);
  - `local`: `inventory_levels`, computed on each side from its own copy of the ledger.

  Site tables get `owner_site_id` (null = the cloud) and `origin` (`cloud` or `site`), both defaulted from the deployment. `private` tables (counters, idempotency keys, rate limits, secrets) stay local to each deployment.
- **Guards, in the database.** `private.assert_owner()` (a row trigger on every site table) refuses changing or deleting a row another deployment owns, creating or keeping a row for another owner, and changing `origin`. `private.assert_cloud_owner()` (a statement trigger on cloud and cloud_only tables) refuses every write on a site. The error is `MAKOLA_NOT_OWNER`; a non-owner sends a request instead (`sync.requests`, L3). The one exception is the sync agent's apply step, marked by the transaction-local setting `makola.sync_apply = on`. The API roles cannot set it: PostgREST sets only `request.*` settings and no exposed function runs `set_config`. L3's apply function will be its only setter, and it will check that the caller is the site's own server. `fulfillment_groups.owner_site_id` is on the mutable-column allowlist, so a handover can move a group to the site, but only through that step.
- **Order numbers (amends ADR-025).** `private.daily_number(origin, k)` gives the k-th number of the business day: site 1001–4999, then 10001–49999; cloud 5001–8999, then 50001–89999; past 43,998 orders from one origin in a day, `MAKOLA_RATE_LIMITED`. The ranges never meet. `private.order_counters` counts per (location, business date, origin), and `locations.first_daily_number` is dropped. Until a location has its site (L5), every order, online or at the till, is placed in the cloud and numbered from 5001.
- **The 86 switch moves to the site.** It lives in the site-owned `public.outlet_availability` (outlet, offering, size or null for the whole offering, `is_available`, `unavailable_until`, `reason`), one row per outlet, offering and size; no row means available. `offering_locations` keeps the listing and the stock location. `private.offering_available()`, `sellable_items`, `api.set_offering_availability` and `private.restore_availability()` read and write the new table. The schema can 86 one size; Admin still switches the whole dish.
- **Ready for later milestones, unused today:** `orders.catalogue_version` (null until L3 fills it); `stock_allocations` and `allocation_reservations` (ADR-046, L5); `review_flags`; the `sync` schema (outbox, site_sequences, outbox_delivery, inbox, change_log, cursor, requests, failures, audit), created empty, with RLS on and no access for the API roles.
- **Schema rule.** Every new public table gets an ownership rule and its guard in the same migration; `00_schema_rules` fails otherwise.

**Alternatives.** Composite (site, number) keys or a shared sequence: rejected, because two disconnected writers cannot share a sequence, and a composite key would change every foreign key. Clocks or last-write-wins: rejected by ADR-045. Leaving the 86 switch on `offering_locations`: rejected, because staff must change it at the site even while the cloud cannot be reached.

**Consequences.** In the cloud, nothing changes for staff or customers except that daily numbers now start at 5001. L3 must make the cloud's jobs (`release_due_groups`, `expire_uncollected`, the payments sweep) skip groups handed over to a site, or the guard refuses them (R-63). Writes a site must make to cloud-owned tables (an emergency pause, a provisional customer, a local suspension) are designed in L5 as requests or site-owned overrides. Tests: pgTAP `22_sync_ready` (56: ids, numbering and overflow, no collision over every k, the guards in cloud and site mode, handover only through the apply step, the 86 per size, the sync tables closed); three schema-wide rules in `00_schema_rules`; `05_orders` updated for the cloud range and the new 86 table; `pnpm db:concurrency` still issues 21 consecutive, distinct numbers under parallel orders.


## ADR-077 — Launch readiness: an enforced nonce CSP, rate limits that hold under bursts, customer sign-in throttling, a health check, and bot protection built off

**Status: Accepted (M3.8, 2026-12-21). Owner decisions 2026-12-21: the owner supplies the privacy notice and terms; a free external uptime monitor (Q-38); throttle now with Turnstile built and switched off; the leftovers to close are customer contact editing, auto-accept on the Ordering page, and the till and pairing fixes (R-46, R-50). Anonymising a customer on request was not chosen.** **Amended by ADR-081 (2026-12-22):** Turnstile is on for launch, with CAPTCHA protection at Supabase Auth, because the app-side throttle alone could be skipped; the privacy notice and terms have a starter draft that the owner approves.

**Context.** M3.8 makes the Kitchen safe to open to the public. The CSP was planned (SECURITY §7.6) but not enforced; customer sign-in had no throttle of its own (R-38: Supabase sees only the app server's address); nothing told the owner when the site or its jobs stopped; and a load test, run for this milestone, showed that every rate limit could be passed by sending the requests at the same moment.

**Decision.**
- **Content-Security-Policy, enforced on every host, built per request in `proxy.ts`** (`apps/web/src/lib/security/csp.ts`). A fresh nonce per request: `script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` only in `next dev`); Next applies the nonce to its own scripts because the request carries the policy. `style-src 'self' 'unsafe-inline'` (React style attributes; no script runs from styles). The Supabase origin in `img-src` and `connect-src` (with `wss:`); Stripe's origins only on the Pay page `/orders/<ref>/pay` on customer hosts; Turnstile's origin only on customer hosts and only when it is on; Sentry's ingest origin when a DSN is set. `form-action 'self'`, plus the admin and POS origins on staff hosts (the handoff, §12.4) and the Supabase and Google origins on customer hosts when Google sign-in is on. `frame-ancestors 'none'`, `base-uri 'none'`, `object-src 'none'`, `worker-src 'self' blob:`, `upgrade-insecure-requests` over HTTPS. Violations go to `report-uri /api/csp-report`, which logs only the directive, the blocked origin and the path (tokens scrubbed) and stores nothing. Staff hosts also send `X-Robots-Tag: noindex`.
- **Every page renders per request.** A nonce cannot be baked into a cached page, so all six root layouts call `connection()`, and the `revalidate` caching on the landing and menu pages is gone. Admin changes now show at once.
- **Zod runs without its eval probe** (`z.config({ jitless: true })` in `@makola/config`): otherwise it calls `new Function` once per page to test for eval, which the production CSP reports as a violation.
- **Customer sign-in, sign-up and reset are throttled in the database (R-38).** `private.customer_auth_attempts` keeps one row per try with the SHA-256 of the email and of the network address, never the values, for one day (cron `purge_customer_auth_attempts`). Limits: sign-in, 5 failures per email in 15 minutes (counted since its last success) or 20 per address; sign-up and reset, 3 per email or 10 per address per hour. The app calls `api.customer_auth_begin` / `customer_auth_finish` through `admin.ts` (service role only). A throttled reset answers exactly like an allowed one.
- **Limits hold under parallel requests (migration 0050).** Each check (`private.customer_auth_throttled`, `private.login_throttled` for staff sign-in and manager approvals, and the pairing check in `api.device_pair`) takes a transaction advisory lock on the key it counts before counting, so requests for the same email, username, address or the pairing pool queue and each sees the attempts committed before it. Lock order is fixed (account, then address) and each transaction takes one account key, so checks cannot deadlock. `pnpm load:rate-limits` sends 40 parallel tries per limit and fails if more get through than allowed; it runs in CI. Before 0050, 32 to 40 of the 40 got through each limit.
- **Order limits, in the database (migration 0051).** SECURITY §6 promised limits on order creation; none existed. Guests place orders with the publishable key (`api.place_order` is granted to anon), so a limit in the app, or Turnstile, can be skipped by calling the API directly. A before-insert trigger on `public.orders` (`orders_rate_limit`, beside `orders_reject_blocked`) therefore refuses, with `MAKOLA_RATE_LIMITED`: a ninth online order in an hour for one customer, one email or one phone; and a 61st till order in 10 minutes for one cashier. Each count follows an advisory lock on its key. The limits live in the one-row `private.order_limits` (tests lower or raise them inside their transaction). The sync agent's apply step is exempt (ADR-076). There is **no per-address limit on guest orders**: every legitimate guest reaches the database from the app server's address, and a direct caller can rotate emails and phones (R-66).
- **Health check.** `api.health()` (anon) answers only `{database, jobs}`: `jobs` is `late` when an every-minute cron job has not succeeded for 5 minutes or an email has waited 15 minutes. `/api/health` on every host adds the app id and answers 503 when the database does not reply in 4 seconds. An external monitor watches it (LAUNCH_READINESS §2).
- **Bot protection built and off.** Cloudflare Turnstile on sign-up and guest checkout, verified on the server, is on only when both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. With it off, nothing from Cloudflare loads and the CSP does not allow it.
- **API surface.** The hosted Data API exposes only `public` and `api` (`graphql_public` removed from `supabase/config.jsonc`). pgTAP `25_launch_readiness` fixes the access matrix: exactly which tables anon and authenticated may read, which `api` functions anon may call, which are server-only, and that `private`, `sync` and `api` tables grant nothing.
- **Leftovers closed.** `api.update_customer_contact` (managers correct a customer's name, phone and, for guests, email; an account's email is its sign-in address and only the customer changes it; the audit lists the fields changed, not their values). Auto-accept moves from Kitchen displays to Admin → Ordering (`api.save_auto_accept`). The **Registered tills only** switch (`api.save_till_registration`) is on the Ordering page, editable only by someone who may edit every outlet at the location (R-46). `api.device_pair` takes the expected kind and refuses a code of the other kind before using it (R-50).
- **Legal pages.** `/privacy` and `/terms` on the main site, linked from the footer, sign-up and checkout, show a plain "being written" notice and `noindex` until the owner's text is pasted into `apps/web/src/content/legal.ts`. LAUNCH_READINESS §5 lists what the platform collects.

**Alternatives.**
- A static CSP with hashes: rejected, because Next's inline bootstrap scripts change with every build and page.
- Keeping static rendering with a nonce-less policy that allows `'unsafe-inline'` scripts: rejected, because it gives up the main protection a CSP offers.
- Throttling customer sign-in in Supabase Auth alone: not possible, because Supabase sees the app server's address (R-38).
- Unique constraints or `serializable` isolation instead of advisory locks: a count over a time window cannot be a constraint, and serializable retries would surface as errors on the sign-in page.
- Turnstile on from the start: the owner chose to keep third parties off the pages until abuse appears.

**Consequences.**
- Every page now reads the database on each request. At the Kitchen's volume this is small; if it grows, cache data per request, not whole pages (R-64).
- A new third-party script, frame or form target needs a CSP change and a test; the `security` e2e project fails on any violation, collected across every page it visits, and the production log shows `csp-violation` lines.
- Turnstile, when switched on, protects the pages, not the API: a script that calls `api.place_order` with the publishable key skips it. The per-contact order limit and the Kitchen's manual acceptance (auto-accept off for online orders by default) bound the damage; moving guest orders behind the server is the fix if abuse appears (R-66).
- Pairing remains limited platform-wide (30 wrong codes in 10 minutes): someone sending wrong codes can delay pairing for everyone, but cannot pair (R-65).
- Tests: pgTAP `25_launch_readiness` (52) and `26_rate_limits_under_load` (17, including the order limits); Vitest for the CSP builder and report parser; Playwright projects `security` (7) and `a11y` (axe on the main customer and staff screens), plus e2e for the Ordering controls, contact editing, pairing by kind and the sign-in throttle. Owner gates that remain are listed in LAUNCH_READINESS §1.


## ADR-078 — Reports: completed sales on the outlet's local days, computed in one database function

**Status: Accepted (M3.4, 2026-12-21). Owner decisions 2026-12-21: started before the launch; a sale counts once its order is handed over, on the day it is handed over; payment methods and sales per cashier are added to the planned tables (tax collected and busy hours were not chosen); managers and admins only (`reports.view`); key figures, one chart and tabbed tables, in the Orders frame.**

**Context.** FR-M-12 asks for sales by day, item and channel, prep time, cancellations and a CSV export, and the roadmap's acceptance is that totals reconcile with order data to the cent, including allocated discounts and tax. Order money is already stored per group and per line (ADR-032). A payment or a refund belongs to the whole order, which can hold groups of several outlets.

**Decision.**
- **One read-only function.** `api.sales_report(outlet, from, to)` (migration 0052) returns the whole report as JSON. It checks `reports.view` at the outlet: division managers, location managers, the platform admin and viewers have it. It needs no MFA, because the permission only reads. The range must run forwards and cover at most 367 days. The function is `stable` and `security definer`, and only signed-in users can call it. The browser computes nothing; it formats and exports.
- **A sale is a handed-over group.** Groups with status `completed` count, on the local calendar day of `completed_at` in the location's time zone. A day starts at local midnight, so days of 23 or 25 hours come out right. Open, held and cancelled groups are not sales. The figures are the stored ones:
  - gross = subtotal;
  - discounts = line discounts plus each line's share of order discounts;
  - net = gross − discounts;
  - then tax, fees, tips and the total.

  `check_order_totals` keeps each group equal to its lines, so the item table adds up to the summary exactly.
- **The tables:**
  - **By day:** every day of the range, zeros included, with the day's average prep.
  - **By item:** product and size, named by the latest sale.
  - **By channel.**
  - **Payments.**
  - **Refunds.**
  - **Cashiers:** till sales by the staff member who rang them up (`assisted_by_staff_id`).
  - **Prep time:** accepted to ready, as average, median, 90th percentile and longest.
  - **Cancellations:** groups cancelled in the range, with when, who (from the order events), the reason and the value. The latest 200 are listed; the counts cover all of them.
- **Shared money is split with one rule.** `private.split_cents(total, weights)` divides cents by weight with the largest remainder, ties going to the earlier weight, so the parts always add back to the whole.
  - **Payments.** Each completed group gets a share of what was paid on its order, split by group total. "What was paid" counts succeeded, refunded or partly refunded payments, not the pay-at-pickup placeholder, and is capped at the order total. The group's share is then split across the order's payments by amount. What no payment covers shows as **Not paid**.
  - **Refunds.** Refunds settled in the range (`settled_at`) are split across the order's groups by group total, the same way. A refund on a completed sale is subtracted in **After refunds**. A refund on a cancelled order is shown apart, because it was never a sale.
- **The page.** Admin → Finance → Reports (`/kitchen/reports`, workspace `admin.kitchen`; since ADR-093 `/reports`, for both divisions). The database refuses Kitchen staff, who see "Reports are for managers". The page has:
  - a range select kept in the URL: Today, Yesterday, Last 7 days (the default), Last 30 days, This month, Last month, Custom;
  - four key figures: net sales, orders, average order, average prep;
  - net sales by day as columns, beside a Money card that runs from gross to after refunds;
  - the tables in tabs, each with **Export CSV**.

  The browser writes the CSV from the same rows as the table, with money as plain decimals. Any text cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets an apostrophe in front, so a spreadsheet cannot run it as a formula.
- **Indexes for the report's reads:** completed and cancelled groups by outlet and time, and succeeded refunds by settlement time.

**Alternatives.**
- **Counting orders on the day they were placed, or counting open orders:** rejected by the owner. A sale is an order handed over.
- **Summary tables kept by triggers:** not needed at the Kitchen's volume, and they would have to be rebuilt after every correction.
- **Exporting the CSV from a server route:** the browser already holds the exact rows shown, and a second path could drift from the table.
- **Splitting a shared payment by the order's first group, or by floor division:** the first gives one group money that belongs to another, and floor division loses cents.

**Consequences.**
- **Every visit computes the report.** If a long range becomes slow, add a daily summary table filled from the same rules.
- **Sales and refunds are dated differently.** Sales fall on the day they are handed over, refunds on the day they settle. A refund that settles later lowers that later range's After refunds, not the original day's.
- **One outlet per division today.** The page reports on each division's first active outlet among the caller's locations, as Settings does. An outlet picker comes with a second outlet. (The Store's reports came with M5.1, both together with ADR-093.) A location-wide till cash-up across Kitchen and Store is not part of this (R-67).
- **Tests.**
  - pgTAP `27_sales_reports` (56, 76 since ADR-093): a fixture across the change to summer time, with order discounts, line discounts, tax, a fee, a tip, a part-paid shared Kitchen and Store order, split cash and card, and refunds on a sale, on a shared order and on a cancelled order. Every table reconciles to the cent; the tests also cover the edges of the range and the permissions.
  - Vitest `reports.test.ts`: ranges, durations, CSV escaping.
  - e2e `reports` (6, 7 since ADR-093): the figures and the Money card equal the order tables; the chart works by keyboard; the By item export equals the order tables; axe passes on three tabs; a backwards range is refused; Kitchen staff are refused.


## ADR-079 — Promotions: automatic offers, promo codes, points for money off, and menu banners

**Status: Accepted (M3.5, 2026-12-22). Owner decisions 2026-12-21: started before the launch; offers and codes; points for money off; a few banners on the menu; the same on the website and the till; a reward stacks on offers, a code does not; managers and the admin manage them, with the authenticator code; points reset after 12 months without an order.**

**Context.** FR-C-23 asks for promo codes and FR-C-45 for rewards (Q-23). The reference app had promotions, but its screens were large and most of their settings were unused. The owner asked for a small, clear set: Rewards, Coupons and Advert banners. The rules must hold on the website and at the till, and the browser must never decide a price.

**Decision.**
- **Four things, each with few settings.**
  - **Offer** (automatic): a name customers see ("Lunch deal"), % off (1–90) or $ off, for all dishes, some categories or some dishes, with optional start and end, and an on/off switch.
  - **Promo code** (typed at checkout or by the cashier): 4–20 letters and numbers, not case-sensitive; % or $ off; an optional minimum order, total uses and uses per customer (matched by account, email or phone); dates and a switch. Once a code has been used, its code, kind and value are locked; its limits and dates can still change.
  - **Rewards** (one programme per division, off until a manager turns it on): points per $1 spent, points for a reward, and the reward's value. Signed-in customers earn points when a group is handed over, on what its dishes cost after savings. They use one reward at a time at checkout. The till earns and spends points for a found customer who has an account.
  - **Menu banner**: a headline (60), one line of text (140), an optional photo (cropped to 1600 × 500 WebP), an optional button to a dish or a category, dates, a switch and an order. At most three are on; the menu shows those live now. A button whose dish or category is no longer for sale is hidden.
- **How savings combine.**
  - **Offers** price each line. A line gets the best offer for its dish. The offer is worked out on the regular price (the higher of the price and its "was" price), and a dish on sale keeps whichever price is lower, never both (ADR-032).
  - **One extra per order:** a code or a reward, never both.
  - **A code never combines with offers.** If the code saves more than the offers on its division's lines, it replaces them. Otherwise the offers stay and the code is not used: the quote says so (`offers_better`), and the customer and the cashier are told.
  - **A reward goes on top of the offers**, up to what is left to pay for the division's dishes.
  - A code or reward is an order discount, shared across the eligible lines by `private.allocate` (largest remainder), so the lines add up to the order exactly.
- **The database decides.** `private.apply_savings` runs inside `api.quote_cart` and `api.place_order`.
  - The browser and the till send only `coupon_code` or `use_reward`.
  - Placing takes advisory locks on the code and on the customer's points, then checks again: dates, minimum, total uses, uses per customer, and the balance.
  - A refusal is `MAKOLA_CODE_REJECTED` with a reason in plain words, for example "this code needs an order of at least 2000 cents". The app turns the cents into dollars.
  - A quote made before a guest has given an email or phone prices a code that is limited per customer; placing the order checks the customer (migration 0054).
  - The order keeps what it used: `order_savings` (one row, the code or the points) and the offer on each line in `pricing_details`.
- **Points are a ledger.** `reward_ledger` is append-only, with kinds earn, redeem, return, reverse, adjust and expire. A balance is the sum of the customer's rows (merged accounts included).
  - **Earned** when a group is handed over: floor((subtotal − discount) × rate / 100), once per group.
  - **Returned** when the order is cancelled.
  - **Reversed** in proportion when a refund is made, capped at what was earned and at the balance.
  - **Reset to 0** by a nightly job after 12 months without an earn or a redeem. The account shows the date the points would reset.
  - **Adjusted** by hand by managers (`customers.manage`, with the authenticator code, a reason, audited). A balance never goes below 0.
- **Permissions.** `promotions.view` (no code): admin, division managers, Kitchen staff, viewers. `promotions.manage` (sensitive, with the authenticator code): admin and division managers. Every change is audited. Banner photos go to `product-images/banners/<division>/` through storage policies that check `promotions.manage` for that division.
- **The menu.** The `sellable_items` view (now `security_invoker`) and `api.pos_catalogue` carry each size's best offer: its label and its saving on one unit. Tiles show the price after the offer, the regular price struck through and a green badge with the offer's name. The dish sheet shows "{offer} · $X off". `api.live_banners` gives the menu its banners.
- **Screens.**
  - Admin → Customers → **Promotions**: tabs for Offers, Promo codes and Menu banners, each a table with state, an on/off switch and a menu; side panels to create and edit; banners with a live preview and up/down order.
  - Admin → Customers → **Rewards**: the programme's settings and two figures.
  - **Points** on the customer page, with Adjust points.
  - Checkout: **Add a promo code** and "Use N points for $X off" above the totals.
  - The till's checkout: a **Savings** step with the code field and the points switch.
  - The customer's account: **Your points**.

**Alternatives.**
- **A general promotions engine** (conditions, audiences, buy X get Y, stacking rules): rejected by the owner as more than the business uses.
- **Codes on top of offers:** rejected by the owner. It would double discounts on dishes that are already reduced.
- **Points as a column on the customer:** a ledger explains every balance, survives merges and makes refunds and cancellations exact.
- **Colour, placement and size settings on banners:** rejected for a clean menu. The banner takes the menu's style.

**Consequences.**
- **Store.** Offers, codes and banners are per division. The Store gets them when its catalogue arrives (Phase 5); its admin modules show Soon until then.
- **Extras.** An offer reduces the dish's price, not the price of its extras (options with a price).
- **Code guessing.** A guest can try codes through the anonymous quote, limited only by the general request limits (R-68).
- **Refunds before handover.** A refund made before a group is handed over does not reduce the points earned at handover (R-69).
- **Two splitting functions.** `private.split_cents` (reports) and `private.allocate` (orders) both split cents by largest remainder; they could become one.
- **Tests.**
  - pgTAP `28_promotions` (77): offers and the sale-price rule, codes and every refusal, uses per customer and in total (a cancel frees a use), the code-versus-offers rule, allocation [333, 167], rewards on top of offers, earn, return, reverse, expiry, adjust, banners (order, the limit of three, upload permissions), permissions and audit.
  - `25_launch_readiness` now also covers the seven new tables and `live_banners`.
  - Vitest: `pricing.test.ts`, `promotions.test.ts`, the POS `cart.test.ts` and `catalogue.test.ts`.
  - e2e `promotions` (4): a manager creates an offer, a code and a banner; the menu shows them; checkout applies the code; axe; Kitchen staff see it read-only.

---

## ADR-080 — Simple stock, add-on orders at the till, and the audit log for the admin

**Status: Accepted (M3.7, 2026-12-22). Owner decisions 2026-12-22: simple stock (receive, adjust, count, a low-stock line; suppliers, purchase orders and transfers later); each tracked item either sells out at zero or keeps selling and flags; add-ons only at the till, as their own ticket, paid on their own; the audit log for the admin only, with the authenticator code.**

**Context.** M3.7 covers FR-M-14 (audit log view), FR-M-15 (inventory for selected Kitchen items) and add-on orders (FR-C-35, FR-K-17, ADR-034, Q-19). The stock tables, `division_offerings.inventory_mode` and the sale and return movements of `place_order` have existed since migration 0005, but nobody could receive, adjust or count stock, and the menu did not hide an item that had run out. `orders.related_order_id` existed with no rule and no screen. The audit log had rows but no page.

**Decision.**
- **Stock is per item and per outlet, and simple.**
  - A product's **Stock** panel has one setting: *Don't track stock*, *Track · sold out at zero* (`tracked`) or *Track · keep selling at zero* (`tracked_allow_negative`).
  - **Stock levels** (Admin → Inventory) lists the tracked items with on hand, a state and the low-stock line, with All, Low and None left tabs. The states are In stock, Low, Sold out (an item that stops at zero), None left (an item that keeps selling, at zero) and Below zero.
  - An item's panel does one thing at a time:
    - **Receive:** a quantity, an optional cost each and an optional note (`inventory.receive`).
    - **Adjust:** waste, add or take away, with a reason that is required (`inventory.adjust`, with the authenticator code). An item that sells out at zero cannot be taken below 0.
    - **Count:** the number on the shelf. The difference becomes one `count` movement (`inventory.adjust`).
    - **Low-stock line:** stored on `inventory_levels.low_stock_at` (`inventory.adjust`).
  - **Receiving, Adjustments and Stock counts** (Admin → Inventory) are one list of movements by kind, newest first, 50 a page, with Sales as a fourth tab. *(One Stock history page since ADR-092.)*
  - Suppliers, purchase orders and transfers stay "Soon".
- **The database decides.**
  - `api.receive_stock`, `api.adjust_stock`, `api.count_stock` and `api.set_low_stock` check the permission at the outlet. They lock the level row, write the movement through `private.apply_movement` and audit (`inventory.received`, `inventory.adjusted`, `inventory.counted`, `inventory.low_stock_set`).
  - Quantities are positive, at most 100,000, with up to 3 decimals.
  - `api.stock_levels` and `api.stock_activity` need `inventory.view`.
  - **Sold out at zero:** `private.in_stock(mode, location, variant)` is false for a `tracked` size with nothing on hand. `sellable_items.is_available` uses it, so the website, the till and the quote all see the item as sold out. `place_order` already refuses a sale beyond the stock (`OUT_OF_STOCK`).
  - A `tracked_allow_negative` item keeps selling and shows *Below zero* in Stock levels.
- **Add-on orders are made at the till.**
  - In Orders, an order with a group the kitchen has not finished (held, pending, accepted or preparing) has **Add items**. The register shows "Adding to order 1042 · customer" with *Stop adding*. The checkout has no customer step and keeps the original's pickup time when it is still offered.
  - `api.place_order` with `related_order_id` checks four things:
    - the order is made at the till (`origin_app = 'pos'`);
    - the original is at the same location and not cancelled;
    - the original has an open group;
    - the add-on links to the first order of the chain.
  - The add-on takes the original's customer and contact details. It is its own order with its own number, ticket and payment.
  - The KDS ticket, the till's order list and sent card, and the admin order page show "Add-on to 1042". The till's order shows its add-ons' numbers.
  - **Q-19 is answered:** no amendments; add-ons only at the till.
- **The audit log is for the admin.**
  - Migration 0055 takes `audit.view` away from location and division managers. Only `platform_admin` keeps it, and like every admin permission it needs the authenticator code.
  - **Audit log** (Admin → Administration, workspace `admin.platform`) lists entries newest first, 50 a page. Filters: area, person, and a From and To date in the business's time zone. Each entry shows when, who (and on which device), what in plain words, and the area and division. Its side panel shows the details and a before and after table of only the fields that changed.
  - `api.audit_log` checks `audit.view` again and pages by (occurred_at, id).
  - A staff sign-in is written before the session exists, so its actor is "system". Migration 0056 makes the log name the staff member on a sign-in or sign-out, and the person filter finds it.

**Alternatives.**
- **Full inventory** (suppliers, purchase orders, transfers, recipes): rejected for now by the owner. The tables leave room for it.
- **One zero rule for every item:** rejected. Some items are counted loosely and must not stop sales.
- **Add-ons online:** rejected by the owner. A customer who wants more places a new order.
- **Editing a placed order:** ADR-034 still holds.
- **Managers see the audit log:** rejected by the owner. It shows everyone's actions, sign-ins and settings.

**Consequences.**
- **Recipes.** Stock goes down only for the tracked size itself. A recipe (ingredients) is not tracked (later).
- **Costs.** A received cost is kept on the movement. There is no stock valuation report yet.
- **Ready orders.** An add-on cannot join an order that is ready or done: the cashier starts a new order.
- **Tests.**
  - pgTAP `29_stock_addons_audit` (61): permissions, every write and refusal, sold out at zero on the menu, keep selling below zero, add-on rules (till only, open order, the chain, the customer, the labels), the admin-only audit log with its filters and paging. `02_access` now expects a Kitchen manager to see no audit rows.
  - Vitest `stock.test.ts`, `audit.test.ts` and `admin-nav.test.ts`.
  - e2e `stock` (4): track a drink, sold out on the menu, receive, waste, count, Adjustments, the audit log; and `pos` (7), which now adds items to an open order and finds the add-on ticket on the KDS.
---

## ADR-081 — Deployment pipeline and gate, the first admin, CAPTCHA at Supabase Auth, staff lockout by known address, and the pre-launch admin additions

**Status: Accepted (pre-deployment audit, 2026-12-22). Owner decisions 2026-12-22: Turnstile on for launch; staff lockout trusts known addresses; email through Google Workspace; 8.25% confirmed on prepared food; a tax screen, an authenticator reset and a 90-day clean-up of sent emails built before launch; starter privacy notice and terms drafted for review.**

**Context.** The audit before the first hosted deployment found that the pipeline could not deploy what the platform needs (order emails, hosted auth settings), that a new project had no way to get its first admin, and that three limits could be walked around or turned against the staff. The owner then decided the open points. This ADR records what was built; the step-by-step procedure is [DOMAIN_AND_ENVIRONMENT_SETUP.md §7](DOMAIN_AND_ENVIRONMENT_SETUP.md#7-deployment-guide-from-no-accounts-to-live-and-checked).

**Decision.**
- **One pipeline, two targets, a manual production gate.**
  - `Deploy` runs for **staging** after CI passes on the `staging` branch, and for **production** only when someone starts it by hand on `main`, types `deploy production`, and CI has passed for that exact commit. GitHub's required reviewers need a public repository or an Enterprise plan, and a Free private repository has no environments, so the gate does not depend on them. Secrets are repository secrets; the two targets are told apart by name (`STAGING_…`, `PRODUCTION_…`).
  - The steps, in order: check every secret and variable is set → validate the Supabase settings file → migrations (dry run, then apply) → order emails (function secrets, the `notify-outbox` function, the two Vault secrets, then the function signs in to the SMTP server) → hosted auth settings (`config push` of the `remotes` block) → Vercel build and deploy (a custom environment `staging`, or `--prod`) → smoke test (`/api/health` on every host, with the deployed commit and Turnstile on).
  - The Supabase project refs live in the repository (`supabase/config.jsonc` `remotes` and `DEPLOYMENTS`), written by `scripts/set-project-refs.mjs`; a unit test fails if the two disagree. A non-development build fails without a valid Supabase URL, publishable key and secret key.
  - **CI** starts a database for the app job and runs the sign-in, checkout, KDS, POS and admin Playwright projects against a production build, one worker. The uptime workflow runs every two hours, to stay inside a Free plan's Actions minutes; the owner's external monitor is the real alarm.
- **The first admin of a new project** is made once, from the owner's PC, with `scripts/create-first-admin.mjs` and the project's secret key (typed hidden, never stored). `api.create_first_admin` (0057) runs only for the secret key and only while no staff member has signed in; it reuses the ordinary staff checks and writes `staff.first_admin_created` to the audit log. After that every account is made in Admin → Staff.
- **Production data starts from one file.** `supabase/seed/01_business.sql` holds the business, outlets, hours, prep station, tax rates and stock locations, in one transaction. The demo catalogue (02) and the development staff (03) are never loaded in production.
- **CAPTCHA protection at Supabase Auth; password calls go through the server key.**
  - Supabase Auth has CAPTCHA protection on (Turnstile), locally and hosted. It refuses a password sign-in, a sign-up or a password reset that carries only the publishable key and no valid Turnstile token. A request made with the server key passes.
  - The app makes those three calls only from the server, through `passwordSignIn`, `signUpWithPassword` and `sendPasswordResetEmail` in `packages/database/src/admin.ts`. Each uses its own client, which is dropped afterwards, so a session never stays on a client that holds the server key. The caller still checks the account type and applies its throttle first.
  - So the app is the only door: its own limits (ADR-077) and its Turnstile check can no longer be skipped by calling Supabase Auth directly with the publishable key. This corrects ADR-077 and R-38, which assumed the app's throttle was enough.
  - The app checks a Turnstile token on **customer** sign-in, sign-up, password reset and guest checkout. Staff sign-in, the till unlock and manager approval have no widget: a till must not depend on Cloudflare, and they are covered by the staff throttle and, where the role requires it, the authenticator code. The widget asks for a new token after every server answer, because a token works once.
  - Locally and in CI the secret is Cloudflare's published test secret that refuses every token. The whole sign-in test suite therefore proves that no path depends on a token, and `e2e/security.spec.ts` proves a direct call is refused.
  - `/api/health` reports `turnstile: on|off` and the deploy smoke test expects `on`.
  - Guest orders are not Supabase Auth calls: `api.place_order` can still be called directly with the publishable key, within the limits of 0051 (R-66). The switch for that is guest checkout off (Admin → Location → Ordering).
- **Staff lockout that outsiders cannot trigger (0059).**
  - Before: five wrong passwords for a username in 15 minutes locked that username everywhere, and each refused try extended the lock, so anyone who knew a username could keep that person out and keep their till locked.
  - Now `private.login_throttled` treats an address the person has signed in from in the last 30 days as known: it is judged on its own five tries since its own last success, and its tries do not count against other addresses. Every other address shares one limit of five failed tries per username per 15 minutes, which a success elsewhere does not reset. The limit of 20 failed tries per address is unchanged. Sign-in, till unlock and manager approval all use it.
- **Staff ids are not readable through the Data API (0058).** A staff id is half of a staff login address. Column grants hide `offering_prices.created_by`, `orders.assisted_by_staff_id`, `order_events.actor_id` and `payments.collected_by_staff_id`.
- **Retention (0058, 0059).** Daily jobs delete finished emails (sent, failed, withdrawn) 90 days after they were created, pairing failures after a day, and scheduled-job history after 7 days. Staff sign-in attempts were already deleted after 30 days (0010), which is the window the known-address rule reads. Orders are not touched.
- **Sales tax in Admin (0060).** Admin → Location → Business has a **Sales tax** card, for the admin only: platform-wide `platform.manage` with the authenticator code (`private.require_tax_admin`), which is stricter than the rest of that page (`settings.edit`, ADR-075). Nobody else sees the card. It shows one row per tax category of the location: the rate charged now, since when, and Confirmed, Not confirmed or Not set. `api.set_tax_rate` closes the current row at `now()` and starts a new one when the rate changes, so history is kept and past orders keep the rate stored on their lines; a change of only the confirmed mark or the note updates the row in place. Audited as `tax.rate_changed` and `tax.rate_confirmed`, under a "Sales tax" area in the audit log. One location for now. The seed's 8.25% on prepared food is marked confirmed; the Store's categories stay unconfirmed until the Store opens.
- **Reset two-step sign-in (0061).** In Admin → Staff, on an employee's Access section next to "Reset password", shown only when an authenticator is enrolled and the account is not suspended. `api.begin_staff_mfa_reset` needs platform-wide `staff.manage` with the authenticator code, refuses the admin's own account, ends all of the employee's sessions and writes `staff.mfa_reset`; the server then removes the factors through the Auth admin API (`removeStaffMfaFactors` in `packages/database/src/admin.ts`). The employee sets an authenticator up again at the next sign-in. The password is not changed: after a stolen phone, as opposed to a lost one, the admin also resets the password. The only admin losing their phone is still fixed in the Supabase dashboard (DOMAIN §10, R-75).
- **Smaller fixes.** The next-path check refuses a path that resolves to `//host` (an open redirect); every app has an error screen; staging hosts send `noindex`; error reports carry no request contexts; `/api/health` reports whether the server key works; a backslash in an old `/admin` link redirects instead of failing.
- **Email** goes through the business's Google Workspace on port 465 with an app password (2,000 messages a day for the mailbox). Supabase Edge Functions cannot open ports 25 and 587, so both senders use 465. The domain's SPF record must list Google and DKIM must be on before launch.

**Consequences and limits.**
- The CAPTCHA design relies on Supabase Auth letting a server-key request through without a token. It is tested locally on every CI run; the first staging deployment checks it on the hosted platform. If it ever changed, sign-in would fail with a clear error, and turning CAPTCHA protection off in the dashboard restores the old behaviour at once.
- A customer whose browser blocks Turnstile cannot sign in, sign up or check out as a guest while it is on.
- A known address is an IP address: a shop whose address changes falls back to the shared limit until the next successful sign-in, and someone on the shop's own network is treated as known.
- Not built, and recorded in KNOWN_ISSUES: separate cookie names for staging, a limit on promo-code guesses, a per-source limit on pairing attempts, and a current-password check when a customer changes their password.

**Tests.** pgTAP `30_first_admin_hardening` (28), `31_lockout_and_retention` (15), `32_tax_admin` (43), `33_staff_mfa_reset` (19); Vitest for the next-path check, the deployment refs, the Sentry options, the route redirect, the tax percent parsing and the audit labels; e2e: every sign-in test runs with CAPTCHA protection on, the direct-call refusal in `security`, a tax change in `settings` and the authenticator reset in `staff`.

## ADR-082 — Clear access: every permission comes with its screen, "What they can do", and the admin's own roles

**Status: Accepted (owner request, 2026-12-22).** Builds the custom roles left for later by ADR-073 (FR-A-03). Amends ADR-047 and ADR-060 §3 (what an extra permission brings) and ADR-050 (what the sidebar shows).

**Context.** The owner's manager asked for access by specific permissions, as in another product with roles, access groups and tags. The owner asked what happens when someone gets a permission for a screen they cannot open. The database had 41 permissions, seven ready-made roles and extra permissions for one person, but nothing said that "Receive stock" is useless without Admin and the stock page, the staff page did not say what an employee could do or why, and roles could not be made.

**Decision.**
1. **A permission knows what it needs.** `permissions` gains `label` (plain words, shown everywhere), `needs` (permissions it is useless without), `apps` (`admin.access`, `pos.access`; any one is enough), `admin_only` and `is_live` (false for `print.*` until M3b: not offered and not listed). `private.with_needed_permissions` completes a list; the role editor ticks the same way in the browser (`lib/admin/permissions.ts`), and the database decides on save.
2. **An extra permission brings its screen and takes it away.** `api.grant_staff_permission` adds what the employee lacks at any outlet of the chosen scope, with the same reason and end date, linked by `staff_permission_grants.added_with`. The dialog says "Also gives: …" first (`api.extra_permission_needs`). Revoking it revokes its companions; one that another extra permission still needs is given again to that one. Each step is audited.
3. **"What they can do"** on the staff page: the permissions held, by area, with the role or extra permission each comes from, and a warning when one cannot be used yet (its screen or two-step sign-in is missing). "Show all" adds the ones they do not have.
4. **Roles and permissions** (`/roles`, the admin only): every role, its permissions and people. Ready-made roles are read-only and can be copied. The admin's own roles are created, changed and deleted with `api.save_role` and `api.archive_role`. A change counts at once for everyone who has the role. A role in use cannot be deleted; a deleted one is archived, so history keeps its name.
5. **Limits.** `staff.manage`, `platform.manage` and `audit.view` stay with the admin role: never in a custom role or an extra permission. Nobody changes a role they have themselves. A role with a permission that covers every division (`orders.view.all`) is given without a division.
6. **The sidebar follows permissions, not only workspaces.** A module shows when the caller holds its permission in that division; "Soon" modules show only to those who see the settings. The Kitchen and Store pages of Admin open for any permission with a page there (`customers.view`, `inventory.view` and `promotions.view` join `required_any`), and Orders, Products, Categories and Options check their own permission. Hiding is still not the protection: the database checks every row.
7. **Not taken from the example:** access groups and access through tags. More layers make it harder to say why someone may do something.

**Consequences.** Migrations 0062 to 0066. `division_manager` loses `customers.create`, which only works at the till. A new permission must be added with a `label` (required), `needs` and `apps`. If a role is taken away, an extra permission that relied on it may stop working; the staff page says so instead of adding access by itself.

**Tests.** pgTAP `34_roles_and_needed_access` (60, including that every ready-made role has what its permissions need); Vitest for the ticking rule, the grouping, the sources and the sidebar; e2e `admin-staff` (a cashier receives stock in Admin and loses it again; a role is copied, given, changed and deleted).

---

## ADR-083 — The Kitchen and the Store launch together

**Status: Accepted (owner decision, 2026-12-22). Being built: roadmap Phase 5, moved before the launch (M3.9); M5.1 (Store in Admin), M5.2 (Store site, ADR-084), M5.3 (joint checkout, ADR-085), M5.4 (one order, two parts, ADR-090) and M5.5 (the Store's packing display, ADR-095) are done.** Accepts ADR-057. Changes the owner decision of 2026-12-21 that the Kitchen launches first. Amends ADR-052 (when the collection deadline starts).

**Context.** The owner's manager wants more finished before the launch, and the owner decided that groceries are sold online from launch day. The order core already takes one order with one group per division (ADR-007). Checked on 2026-12-22: only three database functions name the Kitchen (`api.save_offering`, `private.check_kitchen_offering`, `private.order_context`), and stock, orders, hours, offers and displays already work per division or per outlet. What is missing is mostly screens: Admin has one Store page with nothing to manage, `store.` shows "Coming soon", and checkout takes Kitchen lines only.

**Decision (owner answers, 2026-12-22).**
1. **One pickup, all together.** A mixed order has one pickup time, the later of its parts, and one order number. The order page shows each part's progress. The customer is told "ready" once, when every part that is not cancelled is ready.
2. **Fixed packs only online.** Meat, fish and other weighed goods sell online as set packs at one price (`sold_by = 'unit'`). Loose weighed items stay in the shop (ADR-035 is unchanged).
3. **The Store has its own display** to pick and pack from: the Kitchen display's framework (ADR-027, ADR-028), showing Store groups only. Like the KDS, it never creates or edits orders.
4. **The joint checkout, the order page and the tracking page live on the main site** in a neutral Makola shell without a division sidebar, with the checkout and order designs the owner approved on 2026-12-22. `kitchen.` and `store.` redirect their `/checkout`, `/orders/<ref>` and `/track/<token>` there, so links in emails already sent keep working.

**What has to change in the order core.**
- **Collection deadline.** `private.expire_uncollected` works per group: groceries packed early would be cancelled as "Not collected" while the food is still being cooked. For a mixed order the clock starts when the last part is ready.
- **Ready and reminder emails.** `private.transition_fulfillment` queues `order_ready` per group and the reminder is per group. Both become one per order.
- **One part cancelled.** Staff cancel a group already (`api.transition_fulfillment`), but `api.request_refund` refunds the whole remaining payment. A paid mixed order needs a refund of one part, and staff need to take out a grocery item that turns out to be missing.
- **Permissions.** A Store manager acts on the Store part only, and never sees the details of the Kitchen part. A refund of one part needs `payments.refund` for that part's outlet only.

**Consequences.** The launch moves until the Store is ready, and the Kitchen waits for it. Launch gates G-1 (grocery tax), G-6, G-7 and G-10 now cover the Store too. Production keeps the Store offline (ADR-033) until M5.7 is done. If plans change, the Kitchen can still open alone: the Store stays behind its outlet switch, and every step below is built so that a Kitchen-only cart keeps working.

**Open.** Grocery tax rates (Q-04); Store opening hours (Q-09); how many products there are and where the list comes from (a spreadsheet import may be needed); whether offers and reward points cover groceries from day one.

## ADR-084 — The Store's site shares the Kitchen's frame, and low stock is public

**Status: Accepted (2026-12-22). Built (M5.2).** Applies ADR-083. Settles FR-ST-01's open design question with its default.

**Context.** `store.` showed "Coming soon". The Store needs a home, categories, search and product pages, and will hold many more products than the Kitchen has dishes. The checkout for both moves to the main site next (M5.3).

**Decision.**
1. **One set of components.** The Kitchen's shell, menu, item dialog and cart take a `division`; the words that differ are data (`lib/catalogue/shop.ts`). There is no second storefront to keep in step. The files keep their `Kitchen*` names.
2. **Built for a long list.** The catalogue is read in pages of 1,000 rows. From 25 products the Store's home shows a shelf per category; lists draw 60 tiles at a time.
3. **Weighed items are shown, never sold online** (ADR-035, ADR-083). The page offers no button and `POST /api/cart` refuses them.
4. **How many are left is public only when it is low** (migration 0068). Anyone can read "3 left"; above the low-stock line the number stays private, because it tells a competitor what the shop holds. The cart stops at that number. It holds no stock: the order still checks the real count.
5. **The cart holds 40 different items**, not 20. The cookie's 3.6 KB limit is unchanged, so a cart of dishes with many extras fills sooner, and is refused with a message, never cut short.

**Consequences.** A change to the menu changes both sites. Groceries are checked out with everything else since M5.3 (ADR-085); production keeps `store.` on its holding page until M5.7. The old placeholder and first storefront parts (`ComingSoon`, `DivisionHome`, `StorefrontShell`, `ProductDetail`, `AddToCart`) are removed.

## ADR-085 — The joint checkout on the main site

**Status: Accepted (2026-12-22). Built (M5.3).** Applies ADR-057 and ADR-083, and settles what they left open.

**Context.** The owner chose one checkout, on the main site, with one pickup for the whole order. The order core already priced and placed one order with several groups; the pages, the carts and the order's origin were Kitchen-only.

**Decision.**
1. **`origin_app` is `landing`** for every online order from now on (migrations 0069 and 0070). `kitchen` and `store` stay valid for older orders. Which division a line belongs to is on its group, not on the origin.
2. **The server builds the order from the cart cookie.** `checkoutCart()` in `lib/checkout/checkout.ts` takes each line's division from the catalogue and makes one group per division, Kitchen first. The browser sends the time, the contact and the total it was shown.
3. **One pickup** (`lib/checkout/pickup.ts`). ASAP needs every part to be able to start now; the times offered are those every outlet offers; "Ready in" uses the longest prep. With no time in common, the page says so and the customer orders from one at a time.
4. **A division that takes no online orders** (its app is not live, or its outlet switch is off) is left out and named on the page, and its items stay in the cart. A guest cannot read the items of a switched-off outlet at all, but can read a sold-out item, which is how the two are told apart. Sold-out items leave the cart with the order.
5. **Pay now is offered only when every division in the order takes cards**, with the shortest of their times to pay. Points come from the first division in the order with a programme, as in `private.apply_savings`.
6. **The order page is as far along as its slowest part** that is not cancelled. A mixed order shows one tracker per part, and the Store says Packing where the Kitchen says Preparing.
7. **Old addresses redirect** (307) from `kitchen.` and `store.`: `/checkout`, `/orders/…` and `/track/…`, with the query string. The `mk-orders` cookie is host-only and now belongs to the main site, so a guest's by-reference link from before the move answers 404; the tracking link in the email works. Nothing was in production.

**Consequences.** Emails link to the main site (`MAIN_SITE_URL`; `KITCHEN_SITE_URL` still works through the redirect). Until M5.4, a mixed order still had a collection deadline, a ready email and a reminder **per part**, and a refund took the whole payment. *(Settled by ADR-090, 2026-12-22.)*

**Tests.** pgTAP `36_joint_checkout` (14); Vitest `pickup.test.ts`; e2e `joint-checkout` (5) and `kitchen-checkout`, which now runs on the main site.

## ADR-086 — Staff details: names, contact, work and personal

**Status: Accepted (owner, 2026-12-22). Built.** Extends ADR-073.

**Context.** A staff member was a username and one name box. The owner asked for first name, last name, email "and other important information", and chose the fields and who sees them.

**Decision.**
1. **Name.** First and last name, both asked for when inviting. They write `display_name`, which every screen, receipt and log already shows. A name typed earlier in one box is split at its last word when the form opens; saving a name keeps the two parts.
2. **Contact and work details:** email, phone, job title, employment (full-time, part-time, temporary), start date and staff number (unique). Seen by the admin, and by managers for the staff they already see.
3. **Personal details:** emergency contact (name, phone, relationship), date of birth, home address and private notes. **Only the admin** gets them, with two-step sign-in; for anyone else the database answers null.
4. **Only the admin changes them**, their own included: details open nothing, so the "not your own record" rule of ADR-073 does not apply.
5. **They live in `private.staff_details`**, not on `staff_members`, whose whole row a manager can read under RLS. No session reads the table; `api.staff_member` and `api.save_staff_details` are the only way in and out. The email stays in `staff_members.contact_email`, which the missed-order alert uses (ADR-063).
6. **The audit log names the details that changed, never their values.** A new name is logged with both names, as before.
7. **Not collected:** government ID numbers and bank details. They belong in a payroll service.

**Consequences.** Migrations 0071 and 0072. `api.update_staff_name` is gone; `api.check_new_staff` and `api.create_staff_member` take the details. Staff still sign in with their username, and the email is never a way in. Details stay after someone is deactivated, until the admin clears them.

**Tests.** pgTAP `38_staff_details` (35); Vitest `staff.test.ts`; e2e `admin-staff` (11).

## ADR-087 — Managers use the till

**Status: Accepted (owner, 2026-12-22). Built.** Amends ADR-047 (roles), ADR-050 and ADR-060 (landing).

**Context.** `division_manager` held no `pos.*` permission, so a manager was refused at the till and could not approve a cashier's void there either (an approver needs the permission they approve, ADR-062). The refusal named nobody: the owner, signed in on Admin as one account and on the till as another, could not tell which was refused.

**Decision.**
1. **A division manager has what a POS supervisor has at their division's outlets:** `pos.access`, `pos.order.create`, `pos.payment.record`, `pos.order.override_cutoff`, `pos.order.void_unpaid`, and `customers.create`. A Kitchen manager sells Kitchen items only; a manager of both divisions sells both.
2. **A location manager alone does not sell.** That role looks after devices and reports.
3. **On a paired till, sign-in opens the register** for anyone who may use it, before any default workspace. On any other browser Admin still comes first.
4. **The 403 page says who is signed in** and offers **Sign in as someone else**, which ends the session on both staff sites, like every staff sign-out.

**Consequences.** Migration 0073. Managers keep two-step sign-in, so they enter an authenticator code at the till. Their Admin now shows **Switch app**. The till cookie only chooses the page to open: permissions are checked as before.

**Tests.** pgTAP `02_access` and `06_staff_identity`; Vitest `workspaces.test.ts`; e2e `pos` (a manager on a till) and `auth` (the 403 page).

## ADR-088 — Selling by weight at the till

**Status: Accepted (owner, 2026-12-22: loose items are sold by weight at the counter). Built.** Completes ADR-035 at the till; replaces "Weighed items are hidden" in ADR-058.

**Context.** The order core always took decimal quantities for weighed variants, at the counter only (ADR-035, ADR-083). The till hid them, so an item sold only by weight showed as "Sold out, $0.00".

**Decision.**
1. **The cashier types the weight.** Tapping a weighed item opens the options dialog with one Weight box, up to two decimals, and the price as it is typed. Enter adds it. A bare tap never adds a weighed item.
2. **Each weighing is its own line.** Two pieces of the same meat do not merge, a piece counts as one item in the cart, and tapping its weight corrects it.
3. **The price is the database's.** The till shows an estimate rounded once per line, like `private.price_cart`; `api.quote_cart` and `api.place_order` decide.
4. **More than the stock is refused at the till**, adding up every line of the item, and again by the database.
5. **An item with packs and loose weight shows its packs' price** on the card; both are offered in the dialog.
6. **No scale is connected.** The cashier reads the weight off a separate scale. A connected scale is hardware work for later, with ADR-029.

**Consequences.** Migration 0074 adds `unit` to the items of `private.pos_order_json`, so Orders reads "1.35 lb Goat Meat". Admin creates such items since ADR-089. Admin orders, the customer's order page and emails still write a weight as a count ("1.35×").

**Tests.** pgTAP `05_orders`; Vitest `cart.test.ts` and `catalogue.test.ts`; e2e `pos` (goat meat by weight).

## ADR-089 — Items sold by weight in Admin

**Status: Accepted (owner, 2026-12-22). Built.** Completes ADR-088; extends ADR-083 (packs).

**Context.** The till sells by weight (ADR-088), but the Store's product form made packs only, and the stock pages left weighed items out, so such an item could be neither created nor stocked in Admin.

**Decision.**
1. **Every price in the Store's form says what it is per: `pack` or `lb`.** One product can have both. A row per lb is named "Per lb" unless it is given a name ("Boneless").
2. **Pounds only, to the hundredth** (`quantity_step` 0.01). The database also knows kg, g and oz; the form does not offer them.
3. **What a row is sold by is fixed once saved,** because its stock and past sales are counted in it. To change it, remove the row and add another.
4. **Stock of loose items is received, adjusted and counted in lb** on the same pages, with the unit beside every quantity.
5. **The products list shows a pack's price;** "/ lb" only when loose weight is all there is.
6. **The Kitchen's form is unchanged:** dishes have sizes.

**Consequences.** Migration 0075: `api.stock_levels` lists weighed variants and `api.stock_activity` carries `unit`. The pack rows take a second line for barcode and SKU where the panel is narrower than 720px.

**Tests.** pgTAP `29_stock_addons_audit`; Vitest `stock.test.ts`; e2e `admin-store` (a loose price beside packs, and its stock by weight).

## ADR-090 — One order, two parts: one ready email and deadline, items taken out, refunds of a part

**Status: Accepted (owner answers, 2026-12-22). Built (M5.4).** Applies ADR-083. Amends ADR-052 (the deadline is per order, and an order not collected keeps its charge), ADR-074 (a refund can follow a change, and can be for one part) and ADR-085 (its consequence "until M5.4" no longer holds).

**Context.** A mixed order is collected once, but the database judged each part on its own: groceries packed early would be cancelled as "Not collected" while the food was cooking; the customer got a "ready" email and a reminder per part; a cancelled part was still charged at the till, because the amount due was the order's total less what was paid; a refund always took the whole payment; and staff could not take out a grocery item that turned out to be missing. Orders, parts and lines never change once placed (their totals are checked and guarded).

**Decision (owner answers, 2026-12-22).**
1. **One deadline, one reminder, one ready email per order.** The order is "ready" when every part that is not cancelled is ready (or already handed over). The deadline starts when the last part was ready (or at the pickup time, if later) and lasts the longest of the parts' outlets' settings; the reminder goes halfway. Past the deadline every waiting part is cancelled together as not collected. An undo of "ready" withdraws an unsent email, and the next "ready" sends again.
2. **Packing staff take out a missing item** (`orders.fulfill` at the part's outlet, with a reason, shown to the customer). Some of a line's units, or a weighed line whole; never the last thing in a part (cancel the part instead); not once the order is paid at the counter, and not while it waits for its online payment. The line stays as it was; `order_item_removals` records what was taken out, at the line's own amounts pro rata by quantity, worked out cumulatively so that a line taken out in steps adds up to the line to the cent. **The customer keeps the discount**: the line's share of it leaves with the line, and offers are not worked out again. Stock is not put back: the item was not there.
3. **The customer owes only for what is left.** What an order costs now is the sum of its parts: nothing for a cancelled part, unless it was cancelled as not collected (`charge_kept`: the food was made), and each part's total less what was taken out. The till and Admin take what is owed less what was paid and not refunded; the payment status compares what was paid with what is owed.
4. **A card payment is refunded the difference automatically** when a part is cancelled or an item is taken out (refund kind `order_change`, with the part and the removal it is for). The refund never exceeds what the payment holds beyond what is owed, counting refunds already queued, so a repeated call refunds nothing more. A part cancelled while the online payment was on its way is refunded when the payment arrives; a payment that arrives after the whole order was cancelled is refunded in full by the webhook, as before. Money taken at the counter for a part cancelled afterwards is handed back there.
5. **The customer is emailed** ("Your order has changed", or "was cancelled" when nothing is left): what was taken out and why, which part was cancelled, the new total, and the refund. One email covers the changes of three minutes, so a packer taking out three items sends one. A customer's own cancellation and an order not collected send none.
6. **A refund of one part** needs `payments.refund` at that part's outlet only, with the authenticator step-up, and is at most what the part still holds. A refund of the whole order still needs every outlet's.
7. **Points.** A refund that follows a change takes no points back: a cancelled part earns none, and an item taken out is left out of what the part earns.
8. **Reports** count completed sales net of what was taken out; a refund for an item taken out is listed but not subtracted again ("Item taken out"); a refund for one part goes to that part's outlet.

**Consequences.** Migrations 0077 (`refund_kind` `order_change`, on its own because a new enum value cannot be used in the transaction that adds it), 0078 (`order_item_removals`, `refunds.fulfillment_group_id` and `order_item_removal_id`, `fulfillment_groups.charge_kept`; what is owed and due; the order core, deadline job and points triggers), 0079 (the views of Admin, the till, the displays, the customer's page, the emails and the reports; `api.request_refund` takes an optional part) and 0080 (`charge_kept` on the mutable-column list; the parts a person may refund). Admin has "Take out" on each line, "Cancel the Store part" on a mixed order and "Refund the Store part" for a manager without the other outlet's refund permission. Packing staff can now cause a refund to the customer's own card without a step-up code; it is limited to the item's own amount, recorded with a reason and audited (`order.item_removed`), and the money can only go back to the card that paid. Cancelling a whole card-paid order also refunds it now, where before staff refunded it separately.

**Tests.** pgTAP `39_order_parts` (35), and `05_orders`, `10_collection_deadline`, `25_launch_readiness` updated for the per-order email and reminder and the new table; e2e `order-parts` (2).

## ADR-091 — One Devices page in Admin

**Status: Accepted (owner request, 2026-12-22). Built.** Amends ADR-060 (the Devices group), and ADR-063 and ADR-064 (two pages, a view-only page).

**Context.** The menu had a Devices group with two pages: Kitchen displays, and Printers and devices, which held only the tills. The owner asked for all devices in one place without a dropdown, on the Kitchen displays design ("i love everything about it"), and for the "Printers and devices" link to go.

**Decision.**
1. **One link, Devices (`/devices`), with no group.** `/kitchen/displays`, `/kitchen/kds` and `/location` redirect there, so bookmarks and the `admin.location` workspace path keep working.
2. **One list on the Kitchen displays design,** with a type filter: All, Tills, Kitchen displays, Printers. A till is now added and managed in the same side panel as a display.
3. **Printers say "Soon"** in the filter and in the Add menu until printing is built (Phase 3b).
4. **Each person sees only the devices they may manage.** `devices.manage` at the location shows every device; `displays.manage` at a Kitchen outlet shows that Kitchen's displays, without the filter. Anyone else has no link, and the page answers 403. So a Kitchen manager no longer sees the tills, and a Store manager, who manages no device, no longer sees the page (both could look before, not change).
5. **Kitchen settings** stay on this page, for those who manage the Kitchen's displays.

**Consequences.** No migration: the page reads `api.list_devices` as before and leaves out what the person may not manage; the database still checks every change (`private.require_display_manager`), and still returns every device of the location to a holder of `devices.view`. That permission by itself opens no page. The text shown before pairing a device again now says that the device in use stops at once, which is what `api.reissue_pairing_code` has always done; it said the old one kept working until the new one was paired.

**Tests.** Vitest `scope.test.ts` and `admin-nav.test.ts`; e2e `devices`, `kds` and `store-admin`.

## ADR-092 — One Stock history page in Admin

**Status: Accepted (owner, 2026-12-22: "Yes, merge them"). Built.** Amends ADR-080 (the stock pages).

**Context.** Receiving, Adjustments and Stock counts were three menu links and also tabs of the same list, and Sales was only a tab. Choosing Sales opened a page with no link of its own, so the menu lit up Stock levels and the owner thought they had been sent there. Receiving also did not receive anything: stock is received on Stock levels.

**Decision.**
1. **Two working links in Inventory:** Stock levels (see, receive, adjust and count) and **Stock history** (`/kitchen/stock/history`, `/store/stock/history`; `/stock/history` for both since ADR-093), with the tabs All, Received, Adjustments, Counts and Sales. The tab is `?show=` in the address, so the menu stays on Stock history whichever is chosen.
2. **All is new and comes first.** The database could already return every kind.
3. The old addresses (`/stock/received`, `adjustments`, `counts`, `sold`) redirect to their tab.
4. Suppliers, Purchase orders and Transfers stay "Soon".

**Consequences.** No migration. Weighed items now show their unit in the list ("+12.35 lb"), which ADR-089 promised and the list left out. Known limit, as before: "Show more" continues from the time of the last row, so when more than one change was recorded at the same moment (one order with several tracked items) and the 50th row falls between them, the rest of that moment is not listed. *(Fixed by ADR-093.)*

**Tests.** Vitest `stock.test.ts` and `admin-nav.test.ts`; e2e `store-admin`, `stock` and `staff`.

## ADR-093 — One Admin for the Kitchen and the Store; no division switch

**Status: Accepted (owner, 2026-12-22: "Yes, start with Orders", then "Yes, do the stock pages next", then "Yes, Products next", then "Yes, Reports next", then "Yes, settings next"; and on 2026-12-23, for Staff, Promotions and Rewards, point 13). Built.** Amends ADR-060 §2 (the division switch), ADR-078 (one outlet per report), ADR-083 (Orders, stock, Products and Reports per division) and ADR-092 (the address of Stock history).

**Context.** Someone who runs both divisions saw one at a time: an order with dishes and groceries was split over two lists, and a new Store order gave no alert while the Kitchen was open. The owner asked whether the switch is needed at all. Customers, Staff and Devices already work without it.

**Decision.**
1. **The choice moves from the top bar to the page.** Lists that can be read together get a filter All, Kitchen, Store (Orders, Stock levels, Stock history, Products); pages whose settings differ get Kitchen and Store tabs (Business, Ordering, Categories); Reports adds both up or shows one. Each page changed on its own, and the switch went with the last one.
2. **Orders is `/orders`,** one list of both divisions, with the filter and a "Sold by" column. An order with two parts keeps a row for each, next to each other, because each has its own status. The choice is `?show=` in the address, so a refresh, Back and the day picker keep it.
3. **The new-order alert covers both** whatever the filter says; Show brings the order into view.
4. **One division, no filter:** a Kitchen or Store manager sees the list as before. The database still decides: `api.division_orders` and `api.outlet_order` return only outlets where the person holds `orders.view`.
5. **Stock levels is `/stock` and Stock history is `/stock/history`,** each one list with the same filter and column. A product both divisions sell has a line for each, because each has its own stock; the item's panel says whose it is ("48 on hand in the Store"). On Stock history the division is `?show=` and the kind of change is now `?kind=`.
6. **Two histories read as one.** Each outlet's changes come 50 at a time, so the joint list stops where the first cut-off page does and goes on from there: nothing is skipped or listed twice. This also ends the limit noted in ADR-092, where changes of one order could be lost between two pages.
7. **Products is `/products`,** one list with the same filter and column. A product both divisions sell has a row for each, because its price, status and photo choice are each division's own. The category filter groups its choices by division and lists one division's when one is chosen.
8. **A product still belongs to one division,** and the Kitchen's form (sizes, prep time, options) and the Store's (packs, SKU, barcode) stay different. So **New product** opens a menu, "Kitchen dish" or "Store product", while both are listed, and goes straight to the form when the filter names one. `/products/<id>` finds the division from the product and opens it only for staff of that division; a line under the title says whose it is. Cancel and Save return to the list with the same filter.
9. **Reports is `/reports`,** All, Kitchen or Store beside the range. All is worked out in the database, not by adding two reports in the browser: `api.sales_report_together(outlets, from, to)` (migration 0082) and `api.sales_report` share one body, `private.sales_report_for`, and `reports.view` is checked at every outlet asked for.
   - **Money adds up exactly:** every amount under All is the Kitchen's plus the Store's, to the cent.
   - **An order with two parts counts once,** so All can show fewer orders than the two sides added, and its average order is net sales over those orders. A line on By day says so.
   - **Prep times are taken over every part,** because a median cannot be worked out from two medians.
   - **A payment for both parts is whole again** under All, and so is a refund. A refund that falls on a completed and on a cancelled part takes two rows, because only the first lowers the sales.
   - By item, Refunds and Cancellations have a "Sold by" column. The file is named for the choice (`makola-all-by-item-…`). Outlets that differ in currency or time zone are refused, not added.
10. **The switch is gone** from the top bar (2026-12-23), and the sidebar is the same whichever side was used last. **Business, Ordering and Categories** keep an address for each side (`/kitchen/hours`, `/store/hours`) joined by **Kitchen** and **Store** tabs under the title, shown only to someone who may open both. Their sidebar link opens the side last used (the `mk-admin-division` cookie, a preference). Ordering asks **Leave without saving?** when a tab would lose changes. The foot of the sidebar names both sites, "View Kitchen site" and "View Store site".
11. The old addresses (`/kitchen/orders`, `/store/orders`, an order's page under them, `/kitchen/stock…`, `/store/stock…`, `/kitchen/products…`, `/store/products…`, `/kitchen/reports`, `/store/reports` with their range, and `/kitchen/promotions`, `/store/promotions` with their tab) redirect. Another division's order is now "not found" (404), not "no access" (403).
12. **Promotions is `/promotions`,** one list with a "Where" column and **no filter** (owner). Whose a new offer, code or banner is, is chosen first in its panel, Kitchen or Store, and cannot change afterwards; what it applies to follows the choice, and the message says where it went. Only the divisions where the person holds `promotions.manage` are offered. The limit of three banners and the order of banners stay each division's own. If one division's list cannot be read the page says so, rather than showing half.
13. **Staff stays one list of people** (owner: "it is just staff"), with All, Kitchen, Store beside the search for whoever sees both. A role for every division (the admin, a location's manager) counts in each; someone without a role shows under All only. **Rewards** is one page without a choice: only the Kitchen has a programme.

**Consequences.** One migration, for Reports (0082); the other pages needed none. A refund or chargeback on a two-part order, which both outlets report, is listed once. The table's columns have set widths, so choosing a filter moves nothing, and a wide table now scrolls inside its card instead of widening the page on small screens. Someone with `inventory.view` in one division finds both stock links whichever division they were last in.

**Tests.** pgTAP `27_sales_reports`; Vitest `orders-view.test.ts`, `stock.test.ts`, `product-paths.test.ts`, `reports.test.ts` and `admin-nav.test.ts`; `staff.test.ts`; e2e `store-admin`, `reports`, `promotions`, `settings`, `auth`, `order-parts`, `admin`, `kds`, `payments`, `stock`, `staff`, `a11y` and `security`.

## ADR-094 — Phone orders can include Store items, for pickup

**Status: Accepted (owner, 2026-12-22: "Yes, allow them").** Amends ADR-033 and ADR-058 (Store items on the till were only handed over at the counter, so a phone order could not contain them).

**Context.** A caller who wanted a dish and a grocery item could not order both: the till refused the Store item. Online, one order already holds both parts for one pickup (ADR-057, ADR-090).

**Decision.**
1. The Store outlet takes `pickup` at the till as well as `counter_handover` (migration 0081, data only).
2. **The order type decides.** A walk-in's Store items are still handed over at once. On a phone order they are a pickup, at the same time as the Kitchen's part. The database still refuses `counter_handover` on a phone order.
3. **The kitchen screen shows only the Kitchen's part,** with "Also in this order: Makola Store (n), handled separately". Staff pack the Store's part from Admin → Orders.
4. If the pickup method is switched off for an outlet at the till, a phone order with its items is stopped with a message that says what to do.

**Consequences.** No schema change. A later order reaches the kitchen screen under "Scheduled later" from 4 hours before its start (ADR-056), as before.

**Tests.** pgTAP `13_pos_register`; Vitest `cart.test.ts`; e2e `pos` (a phone order with both parts, days ahead and as soon as possible, watched on a paired kitchen screen).

## ADR-095 — The Store's packing display

**Status: Accepted (owner decisions, 2026-12-23). Built (M5.5).** Applies ADR-083 §3. Amends ADR-064 (who manages displays) and ADR-091 §4 (a Store manager now has Devices).

**Context.** A mixed order's groceries are packed in the shop while its food is cooked. The Kitchen display already reads one outlet's groups (ADR-028), so a screen at the Store outlet shows only the Store's part, and a Kitchen screen never shows it. What it lacked was a way to pack: a grocery order is a list to pick, not a dish to make.

**Decision (owner answers, 2026-12-23).**
1. **A Store screen is a packing display:** the same paired screen at `admin.…/kds`, with the columns **New · Packing · Packed**, "Collected history", and "Do not pack." on a cancelled part.
2. **A tick per line, saved** (migration 0083, `kds_item_picks`, `api.kds_pick`). Ticks survive a refresh or a dropped connection and show on every Store screen. They are packing progress only: the order, its items and what is owed never change, and the part's version does not move. Lines are ticked while the part is accepted or being packed, on an interactive screen at the part's own outlet. Lines are grouped by the shop's first category, in the categories' order ("Other" last). **Packed** with lines not ticked asks first ("2 lines not ticked." · Packed anyway · Back).
3. **Two taps: Start packing, then Packed.** `api.kds_start` accepts and starts a new part in one transaction, through the same `private.transition_fulfillment` checks. The Kitchen keeps Accept, Start and Ready.
4. **A mixed order's Store ticket says how far the Kitchen part is**, never what is in it: "Kitchen part: Not started", "Preparing · ready about 12:40" (started time plus its prep estimate), "Ready since 12:35", "Handed over". A change to one part also signals the screens of the order's other part (no data, ADR-038), and the board's version covers the other part and the ticks, so the line follows within seconds. A Kitchen ticket keeps "Also in this order: Makola Store (n), handled separately".
5. **Store managers manage the Store's displays.** `displays.manage` at the Store outlet already allowed it in the database (ADR-064); Devices now shows a Store manager the Store's displays only, with **Add display** and **Store display settings** (the same screen-wide settings as Kitchen settings, for the Store outlet). Someone who manages every device chooses **Add device** → Kitchen display or Store display; the type filter's "Kitchen displays" is now **Displays**.

**Not changed.** A display still never creates, edits or cancels an order (ADR-028): a missing item is taken out in Admin → Orders (ADR-090), and the Store ticket says what was taken out. The customer is still told "ready" once, when every part is ready (ADR-090).

**Consequences.** Two device functions are open to the anonymous role, `api.kds_pick` and `api.kds_start`; like `kds_transition`, each needs a paired device token and acts only at that device's outlet. A tick is per line, not per unit. "Ready about" is an estimate from the prep time, not a promise.

**Tests.** pgTAP `40_store_display` (28) and `25_launch_readiness` (the access matrix); Vitest `packing.test.ts` and `scope.test.ts`; e2e `store-display` (smanager adds and pairs a Store display; a mixed order's groceries appear only there and its dish only on a Kitchen screen; ticks are saved; the Kitchen part's progress shows; Packed asks when a line is not ticked).

## ADR-096 — Checkout on the till: Order and Checkout, one cart

**Status: Accepted (owner, 2026-12-23: a switch between taking orders and checking customers out; "Build D").** Amends ADR-058 (every till order was submitted unpaid, then its payment recorded) and ADR-033 (groceries handed over at the counter could leave unpaid). Brings forward part of Phase 6 (change, held sales).

**Context.** The till was made for taking orders: a menu to tap, then Submit. In the shop a cashier scans packs, weighs meat, takes money and gives change, with a line of people waiting. A list of products is in the way there, and an unpaid order for groceries that already left the shop is a loss.

**Decision.**
1. **One till, two sides, one cart.** A switch, **Order | Checkout**, on the same page. What is in the cart, the customer, the code and the note stay when the side changes. Each till remembers its side (a cookie, `mk-till-side`). The switch shows only to someone who may record a payment.
2. **Checkout lists no products.** The left holds the sale, newest item first; the right holds the total, a keypad and two buttons, **Card** and **Cash**. There is no Pay step. Six quick items without a barcode sit at the foot (Featured ones first, then Admin's order), and **All** opens the menu.
3. **A sale and its payment are saved together** (migration 0084, `api.sell_at_counter`): it calls `api.place_order`, then `api.record_counter_payment`, in one transaction. If the payment is refused, no order is left behind. Prices, permissions and the total are still the server's. The till's retry key is per sale, so a lost answer never makes a second sale or a second payment.
4. **Walk-in groceries are always paid in Checkout.** On the Order side, a walk-in cart with Store items has a **Checkout** button in place of Submit. Kitchen-only orders and phone orders keep Submit and can be paid later. Kitchen food sold in Checkout goes to the kitchen when it is paid.
5. **Scanners are keyboards.** Digits typed anywhere on the page go to the scan box, and Enter after them looks up the barcode (8 to 14 digits, leading zeros ignored, so a 12-digit UPC matches its 13-digit form). No bridge and no driver. An unknown code says so and changes nothing.
6. **Waiting sales.** Up to six sales as tabs; **+** holds one and starts another. They live in the till's memory only.
7. **Earlier unpaid orders** are paid on the same keypad, from Orders (it opens on Unpaid).
8. **Cards** are charged on the separate card machine; the cashier confirms "Card approved" and the till records it.

**Not included.** Receipts by print or email, a card machine that talks to the till, a customer-facing screen, split payments, the cash drawer, and counting the cash at the end of a shift. EBT/SNAP is not supported.

**Consequences.** `api.pos_catalogue` now carries each size's barcode. A waiting sale is lost when the page is reloaded or the cashier signs out (R-82). A scanner must send Enter after the code (the usual factory setting). Migration 0084 must be applied before this version of the app is deployed.

**Tests.** pgTAP `41_sell_at_counter` (24); Vitest `checkout.test.ts`, `sales.test.ts`; e2e `pos-checkout` (scanning, weights, a waiting sale, change, a lost answer, card, an earlier order, five screen sizes, axe) and `pos` (groceries on the Order side go through Checkout).
