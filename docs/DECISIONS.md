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
- After each migration, `pnpm db:snapshot` writes `supabase/snapshot/schema.sql` (`supabase db dump --local --schema public,api,private,sync`; `sync` added with ADR-133). CI fails if the snapshot is stale. Reviewers read the snapshot to see the **current** definition of any function. This fixes the reference app's "find the latest CREATE OR REPLACE" problem.
- Each migration has a rollback script in `supabase/rollback/` until production launch. After launch, prefer forward-fix migrations, keeping rollbacks for risky changes.
- `pnpm db:types` writes generated types to a temporary file and moves it into place only on success. The old app's `>` redirect could truncate the types file on failure.

---

## ADR-015 — Testing: Vitest, pgTAP (`supabase test db`), Playwright

**Decision.**
- `packages/*`: Vitest unit tests (domain rules, URL helpers, host resolver, env validation).
- Database: pgTAP tests in `supabase/tests/database/*.test.sql`, run by `supabase test db` against the real local Supabase stack (real `auth` schema, roles, RLS). These cover RLS per role, pricing, the order state machine, idempotency and immutability triggers. A test that uses the demo data starts with `\ir demo_data.psql`, which sets aside what was changed in Admin on that computer until the test's rollback.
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
- Details: [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-devices-adr-027-adr-056).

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

**Rule:** no bridge code before approval and a passing spike ([LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §9](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#9-before-printing-is-built)).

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
- **Result (M1.8, 2026-12-20):** Chrome refused the `Domain=localhost` cookie, so development and CI use `localtest.me:3000`. `pnpm test:auth-cookies` passes there in Chrome, Edge and Firefox (DOMAIN §3).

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
   - Authentication audit events sync up with priority. See OFFLINE_FIRST §13.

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

**Status: Accepted (M1.9, 2026-12-20).** Implements ADR-010 (Vercel and Supabase) and ARCHITECTURE §9. The cloud accounts themselves are provisioned by the owner ([DEPLOY.md](DEPLOY.md)). **Amended by ADR-081 (2026-12-22):** the production gate, the staging target, the order-email step and CI were reworked.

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
7. **No second sign-in inside Admin.** Unlike the reference, Finance (and every other module) opens with the staff session: the module's permissions, plus the TOTP already verified for the session family when the employee's roles require MFA (SECURITY §8, §12.4). The only extra check is per action, not per module: a refund needs a TOTP code from the last 5 minutes (SECURITY §6). *(Amended by ADR-121: when `MAKOLA_FINANCE_CODE_MINUTES` is set, the Finance pages also ask for a code of their own.)*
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
- The Edge Function `supabase/functions/notify-outbox` renders plain HTML emails and sends them over SMTP (nodemailer). *(2026-12-26, MAK-025: imports pinned to exact versions, nodemailer 11.4.0 and supabase-js 2.120.1; the templates in `render.ts` are type-checked and tested by `pnpm check`.)* It answers only a POST with the shared secret `x-makola-cron` (constant-time comparison, otherwise 404); `verify_jwt` is off for it.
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
1. **Groups by job.** Dashboard and Orders at the top; Catalogue (Products, Categories, Modifiers); Customers; Inventory; Finance; Devices (Kitchen displays, Printers and devices; the "POS terminals · Soon" item was removed on 2026-12-22, since tills are added on Printers and devices; *one Devices link since ADR-091*); Location (Opening hours, Pickup settings); Facilities (Assets, Maintenance); Administration (Settings, Notifications, Staff, Roles and permissions, Approvals, Audit log; the "Approvals · Soon" item was removed on 2026-12-23 at the owner's request: no such page is planned, and a manager still approves at the till, ADR-062). The Business, Point of sale and Resources groups are gone. A group of one is a top-level link (`components/admin/admin-nav.ts`).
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

**Consequences.** Not built: sub-categories (the table has `parent_id`), Store categories (the Store is not open), and drag to reorder. A photo came with ADR-101 (Store) and ADR-154 (Kitchen).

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
- **`AdminShell` is now the page's content wrapper:** `canvas` gives it the grey page behind white cards (the frame's main area takes the grey when the page asks for it). The top bar's product search shows on the dashboard only (removed altogether on 2026-12-24, ADR-125).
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

**Addendum (2026-12-24).** Migration 0108: `api.staff_customers` also returns `total`, the number of customers that match, for the page numbers under the list (UI_UX §4.6a). `more` stays until the new app is deployed. pgTAP `23` now has 9.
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

**Addendum (2026-12-24, migration 0130; owner: "how is payment setup? don't you think it should be part of admin?", then "Yes, add it").** The keys stay in the server's environment: whoever has the secret key can refund, and neither the database nor a manager's sign-in should be able to give it away. What is an everyday choice stays in Admin (Ordering → Card payment). New: Administration → Settings → **Online payments**, for the admin only, shows how it stands: the Stripe account (asked with the secret key, read only, at most five seconds), test or live, when Stripe's last webhook arrived, On or Off per division, and what is missing. `api.payments_status()` (`platform.manage`) gives the database's part and nothing secret. **A false alarm is fixed:** the payments job calls the server only when work is due, so "has not run for five minutes" was true on every quiet day. `job_stalled` now means that due work has waited more than five minutes (`private.payment_work_late()`). Tests: pgTAP `63_payments_status` (12) and `20_online_payments` (81), Vitest `payments/status`, e2e `admin-settings`. Not tried against a real Stripe account yet.

## ADR-075 — Business details: the location's contact, address and time zone beside the opening hours

**Status: Accepted (owner request, 2026-12-21).** The contact, address and time zone moved to Settings (ADR-107).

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
  - **Rewards** (one programme per division, off until a manager turns it on; **since ADR-135 one programme for the whole business, one balance per customer**): points per $1 spent, points for a reward, and the reward's value. Signed-in customers earn points when a group is handed over, on what its dishes cost after savings. They use one reward at a time at checkout. The till earns and spends points for a found customer who has an account.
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
- **Colour, placement and size settings on banners:** rejected for a clean menu. The banner takes the menu's style. *(2026-12-26: adverts, ADR-136, choose their place (main site, Kitchen menu or both); colour and size stay out.)*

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
    - **Adjust:** waste, add or take away, with a reason that is required (`inventory.adjust`, with the authenticator code). An item that sells out at zero cannot be taken below 0. *(Since 2026-12-23 the panel offers **Waste** only: the owner found it complicated, and a count puts a wrong number right. `api.adjust_stock` still takes a correction, and older corrections stay in the history.)*
    - **Count:** the number on the shelf. The difference becomes one `count` movement (`inventory.adjust`).
    - **Low-stock line:** stored on `inventory_levels.low_stock_at` (`inventory.adjust`).
  - **Receiving, Adjustments and Stock counts** (Admin → Inventory) are one list of movements by kind, newest first, 50 a page, with Sales as a fourth tab. *(One Stock history page since ADR-092.)*
  - Suppliers, purchase orders and transfers stay "Soon" *(all built since: ADR-110, ADR-115, ADR-119)*.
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

**Addendum (2026-12-24).** Migration 0109, for the page numbers under Admin's lists (UI_UX §4.6a): `api.audit_log` and `api.stock_activity` take `page` (from 1, 50 a page) and then return `total`. `api.stock_activity` also takes `outlet_ids`, each checked for `inventory.view`, and every row says its outlet. `before…` and `more` stay until the new app is deployed. pgTAP `29` now has 70.

## ADR-081 — Deployment pipeline and gate, the first admin, CAPTCHA at Supabase Auth, staff lockout by known address, and the pre-launch admin additions

**Status: Accepted (pre-deployment audit, 2026-12-22). Owner decisions 2026-12-22: Turnstile on for launch; staff lockout trusts known addresses; email through Google Workspace; 8.25% confirmed on prepared food; a tax screen, an authenticator reset and a 90-day clean-up of sent emails built before launch; starter privacy notice and terms drafted for review.**

**Context.** The audit before the first hosted deployment found that the pipeline could not deploy what the platform needs (order emails, hosted auth settings), that a new project had no way to get its first admin, and that three limits could be walked around or turned against the staff. The owner then decided the open points. This ADR records what was built; the step-by-step procedure is [DEPLOY.md](DEPLOY.md).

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

**Status: Accepted (2026-12-22). Built (M5.2).** **§1 and §2 amended for the Store by ADR-101 (2026-12-23):** the Store now has its own frame and pages. Applies ADR-083. Settles FR-ST-01's open design question with its default.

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

*(Since ADR-112 the history is a panel on Stock, not a page.)*

**Status: Accepted (owner, 2026-12-22: "Yes, merge them"). Built.** Amends ADR-080 (the stock pages).

**Context.** Receiving, Adjustments and Stock counts were three menu links and also tabs of the same list, and Sales was only a tab. Choosing Sales opened a page with no link of its own, so the menu lit up Stock levels and the owner thought they had been sent there. Receiving also did not receive anything: stock is received on Stock levels.

**Decision.**
1. **Two working links in Inventory:** Stock levels (see, receive, adjust and count) and **Stock history** (`/kitchen/stock/history`, `/store/stock/history`; `/stock/history` for both since ADR-093), with the tabs All, Received, Adjustments, Counts and Sales. The tab is `?show=` in the address, so the menu stays on Stock history whichever is chosen.
2. **All is new and comes first.** The database could already return every kind.
3. The old addresses (`/stock/received`, `adjustments`, `counts`, `sold`) redirect to their tab.
4. Suppliers, Purchase orders and Transfers stay "Soon" *(all built since: ADR-110, ADR-115, ADR-119)*.

**Consequences.** No migration. Weighed items now show their unit in the list ("+12.35 lb"), which ADR-089 promised and the list left out. Known limit, as before: "Show more" continues from the time of the last row, so when more than one change was recorded at the same moment (one order with several tracked items) and the 50th row falls between them, the rest of that moment is not listed. *(Fixed by ADR-093.)*

**Tests.** Vitest `stock.test.ts` and `admin-nav.test.ts`; e2e `store-admin`, `stock` and `staff`.

## ADR-093 — One Admin for the Kitchen and the Store; no division switch

**Status: Accepted (owner, 2026-12-22: "Yes, start with Orders", then "Yes, do the stock pages next", then "Yes, Products next", then "Yes, Reports next", then "Yes, settings next"; and on 2026-12-23, for Staff, Promotions and Rewards, point 13). Built.** Amends ADR-060 §2 (the division switch), ADR-078 (one outlet per report), ADR-083 (Orders, stock, Products and Reports per division) and ADR-092 (the address of Stock history).

**Context.** Someone who runs both divisions saw one at a time: an order with dishes and groceries was split over two lists, and a new Store order gave no alert while the Kitchen was open. The owner asked whether the switch is needed at all. Customers, Staff and Devices already work without it.

**Decision.**
1. **The choice moves from the top bar to the page.** Lists that can be read together get a filter All, Kitchen, Store, a dropdown like the filters beside it (owner, 2026-12-23: as three buttons it still looked like a switch) whose first choice names the list, "All orders", "All staff" (Orders, Stock levels, Stock history, Products, and Categories since the owner missed All there, 2026-12-23); pages whose settings differ get the same dropdown with Kitchen and Store only, in the title row (Business, Ordering; tabs until 2026-12-23, when the owner found they still looked like the old switch); Reports adds both up or shows one. Each page changed on its own, and the switch went with the last one.
2. **Orders is `/orders`,** one list of both divisions, with the filter and a "Sold by" column. An order with two parts keeps a row for each, next to each other, because each has its own status. The choice is `?show=` in the address, so a refresh, Back and the day picker keep it.
3. **The new-order alert covers both** whatever the filter says; Show brings the order into view.
4. **One division, no filter:** a Kitchen or Store manager sees the list as before. The database still decides: `api.division_orders` and `api.outlet_order` return only outlets where the person holds `orders.view`.
5. **Stock levels is `/stock` and Stock history is `/stock/history`,** each one list with the same filter and column. A product both divisions sell has a line for each, because each has its own stock; the item's panel says whose it is ("48 on hand in the Store"). On Stock history the division is `?show=` and the kind of change is now `?kind=`.
6. **Two histories read as one.** Each outlet's changes come 50 at a time, so the joint list stops where the first cut-off page does and goes on from there: nothing is skipped or listed twice. This also ends the limit noted in ADR-092, where changes of one order could be lost between two pages.
7. **Products is `/products`,** one list with the same filter and column. A product both divisions sell has a row for each, because its price, status and photo choice are each division's own. The category filter groups its choices by division and lists one division's when one is chosen.
8. **A product still belongs to one division,** and the Kitchen's form (sizes, prep time, options) and the Store's (packs) stay different (the codes were the Store's only until ADR-153). So **New product** opens a menu, "Kitchen dish" or "Store product", while both are listed, and goes straight to the form when the filter names one. `/products/<id>` finds the division from the product and opens it only for staff of that division; a line under the title says whose it is. Cancel and Save return to the list with the same filter.
9. **Reports is `/reports`,** All, Kitchen or Store beside the range. All is worked out in the database, not by adding two reports in the browser: `api.sales_report_together(outlets, from, to)` (migration 0082) and `api.sales_report` share one body, `private.sales_report_for`, and `reports.view` is checked at every outlet asked for.
   - **Money adds up exactly:** every amount under All is the Kitchen's plus the Store's, to the cent.
   - **An order with two parts counts once,** so All can show fewer orders than the two sides added, and its average order is net sales over those orders. A line on By day says so.
   - **Prep times are taken over every part,** because a median cannot be worked out from two medians.
   - **A payment for both parts is whole again** under All, and so is a refund. A refund that falls on a completed and on a cancelled part takes two rows, because only the first lowers the sales.
   - By item, Refunds and Cancellations have a "Sold by" column. The file is named for the choice (`makola-all-by-item-…`). Outlets that differ in currency or time zone are refused, not added.
10. **The switch is gone** from the top bar (2026-12-23), and the sidebar is the same whichever side was used last. **Business and Ordering** keep an address for each side (`/kitchen/hours`, `/store/hours`) joined by a **Kitchen / Store** dropdown in the title row, beside the page's main button, shown only to someone who may open both. Their sidebar link opens the side last used (the `mk-admin-division` cookie, a preference). Business and Ordering ask **Leave without saving?** when the choice would lose changes. The foot of the sidebar names both sites, "View Kitchen site" and "View Store site".
11. The old addresses (`/kitchen/orders`, `/store/orders`, an order's page under them, `/kitchen/stock…`, `/store/stock…`, `/kitchen/products…`, `/store/products…`, `/kitchen/reports`, `/store/reports` with their range, and `/kitchen/promotions`, `/store/promotions` with their tab, and `/kitchen/categories`, `/store/categories`) redirect. Another division's order is now "not found" (404), not "no access" (403).
12. **Promotions is `/promotions`,** one list with a "Where" column and **no filter** (owner). Whose a new offer, code or banner is, is chosen first in its panel, Kitchen or Store, and cannot change afterwards; what it applies to follows the choice, and the message says where it went. Only the divisions where the person holds `promotions.manage` are offered. The limit of three banners and the order of banners stay each division's own. If one division's list cannot be read the page says so, rather than showing half.
13. **Staff stays one list of people** (owner: "it is just staff"), with the same dropdown (**All staff**, Kitchen, Store) after the search for whoever sees both. A role for every division (the admin, a location's manager) counts in each; someone without a role shows under All staff only. **Rewards** is one page without a choice: only the Kitchen has a programme.
14. **Categories is `/categories`** (2026-12-23), one list with **All categories**, Kitchen and Store and a "Where" column. The Kitchen's come first, then the Store's; each side keeps its own order, so the arrows never move a category into the other. New category asks whose it is while both are listed.

**Consequences.** One migration, for Reports (0082); the other pages needed none. A refund or chargeback on a two-part order, which both outlets report, is listed once. The table's columns have set widths, so choosing a filter moves nothing, and a wide table now scrolls inside its card instead of widening the page on small screens. Someone with `inventory.view` in one division finds both stock links whichever division they were last in.

**Tests.** pgTAP `27_sales_reports`; Vitest `orders-view.test.ts`, `stock.test.ts`, `product-paths.test.ts`, `reports.test.ts` and `admin-nav.test.ts`; `staff.test.ts`; e2e `store-admin`, `reports`, `promotions`, `settings`, `auth`, `order-parts`, `admin`, `kds`, `payments`, `stock`, `staff`, `a11y` and `security`.

**Addendum (2026-12-24).** Point 6 is replaced: the database now lists the changes of both outlets as one list with one count (migration 0109), so Stock history has page numbers and the app no longer joins two lists.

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

**Consequences.** Two device functions are open to the anonymous role, `api.kds_pick` and `api.kds_start`; like `kds_transition`, each needs a paired device token and acts only at that device's outlet. A tick is per line, not per unit. "Ready about" is an estimate from the prep time, not a promise. The board also changes when the order is paid, refunded or voided (migration 0085, found by the M5.6 till check): a payment taken at the till moves no part, so a packed ticket would otherwise go on saying Unpaid. A tick is held on the screen until it is saved, so a board fetched just before it cannot untick it.

**Tests.** pgTAP `40_store_display` (30) and `25_launch_readiness` (the access matrix); Vitest `packing.test.ts` and `scope.test.ts`; e2e `store-display` (smanager adds and pairs a Store display; a mixed order's groceries appear only there and its dish only on a Kitchen screen; ticks are saved; the Kitchen part's progress shows; Packed asks when a line is not ticked) and `till-mixed` (a phone order taken at the till with a dish and a grocery: each screen shows its own part, one cash payment pays both, and both tickets then say Paid).

## ADR-096 — Checkout on the till: Order and Checkout, one cart

**Status: Accepted (owner, 2026-12-23: a switch between taking orders and checking customers out; "Build D").** Amends ADR-058 (every till order was submitted unpaid, then its payment recorded) and ADR-033 (groceries handed over at the counter could leave unpaid). Brings forward part of Phase 6 (change, held sales).

**Context.** The till was made for taking orders: a menu to tap, then Submit. In the shop a cashier scans packs, weighs meat, takes money and gives change, with a line of people waiting. A list of products is in the way there, and an unpaid order for groceries that already left the shop is a loss.

**Decision.**
1. **One till, two sides, ~~one cart~~.** A switch, **Order | Checkout**, on the same page. ~~What is in the cart, the customer, the code and the note stay when the side changes.~~ **Since 2026-12-27 each side has its own cart (ADR-158).** Each till remembers its side (a cookie, `mk-till-side`). The switch shows only to someone who may record a payment.
2. **Checkout lists no products.** The left holds the sale, newest item first; the right holds the total, a keypad and two buttons, **Card** and **Cash**. There is no Pay step. ~~Six quick items without a barcode sit at the foot (Featured ones first, then Admin's order), and **All** opens the menu.~~ **Since 2026-12-23 (owner request) Checkout keeps the Order side's sidebar**: a category or **All** opens its items over the sale, and a second tap, X or adding an item goes back. The quick items are gone, and so is "Goes to the kitchen when paid" on each line (the paid screen says what the kitchen is making).
3. **A sale and its payment are saved together** (migration 0084, `api.sell_at_counter`): it calls `api.place_order`, then `api.record_counter_payment`, in one transaction. If the payment is refused, no order is left behind. Prices, permissions and the total are still the server's. The till's retry key is per sale, so a lost answer never makes a second sale or a second payment.
4. **Walk-in groceries are always paid in Checkout.** On the Order side, a walk-in cart with Store items has a **Checkout** button in place of Submit. Kitchen-only orders and phone orders keep Submit and can be paid later. Kitchen food sold in Checkout goes to the kitchen when it is paid.
5. **Scanners are keyboards** (how a scan is read changed in ADR-152). Digits typed anywhere on the page go to the scan box, and Enter after them looks up the barcode (8 to 14 digits, leading zeros ignored, so a 12-digit UPC matches its 13-digit form). No bridge and no driver. An unknown code says so and changes nothing.
6. **Waiting sales.** Up to six sales as tabs; **+** holds one and starts another. They live in the till's memory only.
7. **Earlier unpaid orders** are paid on the same keypad, from Orders (it opens on Unpaid).
8. **Cards** are charged on the separate card machine; the cashier confirms "Card approved" and the till records it.

**Since 2026-12-24 (ADR-109)** points 2, 7 and 8 are changed: the right holds the total and one button, **Tender**, which opens the payment in place of the sale, in one part or several.

**Not included.** Receipts by print or email, a card machine that talks to the till, a customer-facing screen, the cash drawer, and counting the cash at the end of a shift. ~~Split payments and EBT/SNAP~~: built in ADR-109.

**Consequences.** `api.pos_catalogue` now carries each size's barcode. A waiting sale is lost when the page is reloaded or the cashier signs out (R-82). ~~A scanner must send Enter after the code (the usual factory setting).~~ Enter, Tab or nothing (ADR-152). Migration 0084 must be applied before this version of the app is deployed.

**Tests.** pgTAP `41_sell_at_counter` (24); Vitest `checkout.test.ts`, `sales.test.ts`; e2e `pos-checkout` (scanning, weights, a waiting sale, change, a lost answer, card, an earlier order, five screen sizes, axe) and `pos` (groceries on the Order side go through Checkout).

## ADR-097 — One top bar for both sides of the till, and the side it opens on is set in Admin

**Status: Accepted (owner, 2026-12-23: "let default be configured by admin. also, the switch should have one position").** Amends ADR-096 point 1 (each till remembered its last side for a year) and the till layout of 2026-12-22 (logo, switch and account in the rail; search in the menu's head; Orders beside the customer's name).

**Context.** The switch Order | Checkout stood under the logo on one side and in a top bar on the other, so it jumped when it was pressed. The search, Orders and the account jumped with it. And a till opened on whatever side the last cashier had left it.

**Decision.**
1. **One top bar on both sides:** logo, switch (it starts beside the sidebar, no longer over it: owner request, 2026-12-23; the foot of the sidebar was tried the same day and undone), one box ("Scan or search an item"), Orders with the unpaid count, and the cashier (since 2026-12-23, owner request, a small circle with the initials and Online or Offline under it; the name and the till show on hover and at the top of its menu). It is the same element on both sides, so nothing in it moves; only what is under it changes. Without the right to record a payment there is no switch.
2. **Scanning works on both sides,** and with a mouse the box has the cursor whenever no other field does (owner request, 2026-12-23). On Order, typing filters the menu, Enter adds the first match, and a barcode adds its item.
3. ~~**All / Kitchen / Store stands at the top of the rail**, over the categories it filters.~~ **Since 2026-12-23 (owner request) it stands at the right of the menu's own header line**, opposite the name of what is shown: words with a red bar under the choice, no box.
4. **Each till has its own starting side** (Admin → Devices → the till → **Opens on**; `devices.opens_on`, default Order), because a till at the shop's door and one at the kitchen's counter do different work. It needs `devices.manage` for the location and the authenticator code, and is in the audit log.
5. **The setting is where a sign-in starts, not a lock.** The cashier may switch, and a reload keeps their choice. The next sign-in starts on the till's side again. A change in Admin is taken up the next time the till's page loads. The cookie `mk-till-side` holds the side with a short hash of the sign-in, never the session itself.

**Consequences.** Migration 0086 must be applied before this version of the app is deployed. A device that is not a registered till opens on Order.

**Tests.** pgTAP `42_till_opens_on` (18); Vitest `till-side.test.ts`; e2e `pos-checkout` (the bar's place on both sides at six sizes, scanning on Order, the starting side) and `devices` (setting it).

## ADR-098 — Store products from a spreadsheet, and tax categories the admin manages

**Status: Accepted (owner answers, 2026-12-23). Built (M5.7, the code part).** Amends ADR-081 (tax categories were fixed by migration; only their rates changed in Admin) and FR-A-02.

**Context.** The Store opens with a real grocery catalogue: many products, most with several packs, each with a price, a barcode, a category, a tax category and a count on the shelf. Typed one at a time on Admin → Products that is days of work. Texas taxes some groceries (soft drinks, candy) and not others, and the four tax categories that came with the schema could not be changed.

**Decision (owner answers, 2026-12-23).**
1. **A spreadsheet import for Store products**, on Admin → Products → **Import** (a side panel, not a page: owner, 2026-12-23; a chosen file is checked at once), for whoever may edit the Store's catalogue (prices need the authenticator code, as on the form). A CSV, one row per pack: Name and Price required; Pack, Barcode, SKU, Category, Tax, Stock and Description optional. Rows with the same name are one product's packs. A Category the Store does not have is added. An empty Tax means Grocery (exempt).
2. **New products only.** A product the Store already sells, by name or by one of its barcodes, is skipped and listed as skipped, so the same file can be uploaded again. Changing prices or stock from a file is not part of this.
3. **Checked first, all or nothing.** Choosing a file asks the database to do the whole import and then undo it, so the preview shows what the database itself says of each row: new, skipped, or the problem to fix. While any row has a problem nothing is imported. Products come in as **drafts** unless "On sale" is chosen.
4. **Each product goes through the same checks as the form**: `api.import_products` calls `api.save_offering` for the product and `api.count_stock` for its stock, with the importer's own session. Imported Store products track stock, as typed ones do; a pack without a count has none on hand until stock is received (migration 0088).
5. **Photos stay one at a time**, on each product's page.
6. **The admin manages tax categories** on the Sales tax card: **Add tax category** (name, what it covers, rate, confirmed, note), rename one in its Edit dialog, and **Delete** one. A category that products use asks which category they move to, and only a category with a rate can take them. A deleted category is archived, never erased: order lines keep the code they were charged under, its rate history stays, and no product can be put in it again. The last category cannot be deleted. Admin only, with the authenticator code, as for rates; every change is audited.

**Not changed.** Prices are still never computed in the browser: the file's prices are list prices, saved by the database as typed. The order core and its tax calculation are unchanged. A Store checklist page was offered and declined (the printed launch-day list is used, now DEPLOY.md §7).

**Consequences.** Migrations 0087 and 0088 must be applied before this version of the app is deployed. A file is sent to the database 100 products at a time, each batch all or nothing, to stay inside a request's time limit (about 1.5 s per 100); if a later batch fails after an earlier one was saved, the page says how many were imported, and importing the same file again adds only the rest (R-83). At most 1,000 rows and 1 MB a file. A barcode another product still uses (a Kitchen one, say) is refused, and that product is added on its own page; the codes of archived products are free (0090, ADR-100).

**Tests.** pgTAP `43_import_and_tax_categories` (46); Vitest `product-import.test.ts`; e2e `admin-import` (smanager: a row with a problem stops the import, the preview, the import as drafts with packs, prices, barcodes, category and stock, and the same file again adds nothing) and `settings` (the admin adds, renames and deletes a tax category).

## ADR-099 — A product and its prices are saved in one transaction

**Status: Accepted (owner bug report, 2026-12-23).** Amends the save path of FR-M-01 and FR-M-02.

**Context.** Editing a product called `api.save_product` (name, sizes) and then `api.save_offering` (prices, status) as two transactions. A database check at commit requires every size of an active product to have a price. A new size was committed by the first call without its price, so adding a size or a pack to a product on sale was always refused with "Every size needs a price", whatever price was typed.

**Decision.** `api.save_product_and_offering(p_product, p_offering)` calls both in one transaction, so a new size arrives with its price, or nothing is saved. Each part keeps its own permission check. The commit-time check is unchanged. When it does refuse, the message names the size and the division, which matters for a product both divisions sell.

**Also.** A refused save in Admin shows in the pop-up card (`useAdminFlash`), wherever the page is scrolled to and over an open window, for 8 seconds; the line at the top of the page is gone from the product editor, Products, Orders, an order, a customer, an employee and a role. The error under the field stays, and the cursor goes to the field.

**Consequences.** Migration 0089 must be applied before this version of the app is deployed.

**Tests.** pgTAP `44_save_product_with_prices` (12); e2e `store-admin` (a pack added to a product on sale, and the pop-up in view after a refused save).

## ADR-100 — Saves that cannot half-happen or refuse the innocent, and errors in view

**Status: Accepted (owner request, 2026-12-23).** Follows ADR-099, from a search of the whole project for the same two faults. Amends FR-M-01, FR-M-07 and the uniqueness of SKUs and barcodes (DATABASE_DESIGN, `product_variants`).

**Decision.**
1. **Photos are read before anything is saved.** A photo that is too small or not a photo refuses the save with nothing created; it used to leave the product behind, and a second press made another. If storing a good photo fails after the save, the products list says the product was saved but not its photo.
2. **A size added to a product both divisions sell gets a price in each.** For someone who edits and prices both, the form shows a second price box while there is a new size, and `api.save_product_and_offering(p_product, p_offering, p_other_prices)` saves both sides' prices with it. Only prices of the other division can be sent this way. Someone who manages one division still cannot add a size to it (`catalogue.shared.edit`).
3. **A barcode or SKU belongs to what is in use.** A removed size frees its codes; so does a product once every division that sells it has archived it (`product_variants.codes_held`, kept by a trigger on offerings; the unique indexes cover codes in use). The codes stay on the row. Restoring the product while another uses its code is refused (`MAKOLA_CODE_TAKEN`) until one of them changes. Hiding a product or making it a draft does not free its codes.
4. **Sizes can swap names, barcodes and SKUs in one save**, and a pack can be replaced by one with the same codes: the save lets go of the old values before it sets the new ones.
5. **Errors stand where the person is looking.** Side panels show a refused save in their fixed footer, beside Save. On Business and Ordering, Save is pressable whenever something changed; when a value is wrong it says why in the pop-up card and goes to it, where a greyed button used to say nothing. The customer's Pay page shows a declined card beside the Pay button.

**Not changed.** Business, Ordering, Sales tax, Stock and Devices still save their parts one after another: no part depends on another, and each part saved stays saved.

**Consequences.** Migration 0090 must be applied before this version of the app is deployed; it replaces the two-argument function of 0089.

**Tests.** pgTAP `45_codes_in_use_and_shared_prices` (24); Vitest `outlet-settings` and `product-paths`; e2e `store-admin` (a photo refused before anything is created, two packs swapping barcodes). The Pay page's e2e (`checkout-payments`) needs Stripe test keys.

## ADR-101 — The Store's own shop: the landing frame, shelves, product pages, filters and photos

**Status: Accepted (owner request, 2026-12-23). Built. §1 replaced by ADR-104 (2026-12-23): the Store wears the marketplace's own header and footer.** Amends ADR-084 §1 and §2 for the Store (the Kitchen keeps its frame) and FR-ST-01.

**Context.** In the Kitchen's frame the Store did not look like a grocery shop with many products. The owner asked for a standard above wazobia.market's clarity and chose: the landing page's frame; a full-width Add on each card; a page for each product; category photos, several photos per product, sort and filters, and brands.

**Decision.**
1. **The Store wears the landing frame** (`components/store/StoreFrame.tsx`): the red top line with the phone and the open status; the two-row header with the logo, a search for groceries, the account menu and the rich cart; a row with All categories, Shop all, On offer, the first four categories, Restaurant and the pickup address; and the landing footer. The account pages keep it. ADR-084 §1 (one set of components) now holds for the Kitchen only.
2. **Cards** are white: photo, brand, a two-line name, the pack, the price (the old price struck through on offer) and "Only n left". A red **Add** (since 2026-12-24 a round + beside the price, UI_UX §5.10) turns into a − n + stepper (a bin at one) once the item is in the cart; the stepper stops at what is left, and at 99. A product with several packs has **Choose a pack** (now a ›), which opens its page. A weighed item says In store only; none left says Sold out.
3. **Pages.** The home has a hero (the Store's banners, or a default panel), Shop by category tiles, On offer, and a shelf per category. `/category/<slug>`, `/shop` (`?offer=1` for On offer) and `/search?q=` are shelves with filters at the side (a sheet on phones): category, price band (since 2026-12-25 a range with two handles, UI_UX §5.10), brand (when there is more than one), On offer and In stock. **Sort by** offers Featured, Price low to high, Price high to low and Name, plus Best match on a search. The choices are kept in the address, so a link or a reload keeps them. A shelf shows 48 products, then Show more. `/products/<slug>` is the product's own page: photos, pack, quantity, Add to cart with the total, the stock note, About this product, and More from its category. The old `/#<category>` links land on that category's shelf on the home.
4. **Brands** are `products.brand`, which already existed. They are set in the product editor and by a Brand column in the import (migration 0092: one brand per product, up to 80 characters).
5. **Category photos** (migration 0091): `categories.image_path`, in `categories/<division>/<uuid>.webp`, set in Admin → Categories through `api.set_category_image` (`catalogue.edit` on the division; audited). A category without one shows its first product's photo.
6. **Extra photos** (0091): up to 8 per product besides the main photo, flagged `product_images.in_gallery`, added and removed in the product editor through `api.add_product_photo` and `api.remove_product_photo`. Only those and the main photo show on the product page; a replaced main photo stays hidden. A size's photo is never an extra one, and the main photo changes only by choosing another.

**Not changed.** The cart, the checkout, prices, stock and permissions. Every price and count on the pages comes from `sellable_items`, and the order checks them again (ADR-005, ADR-024).

**Consequences.** Migrations 0091 and 0092 must be applied before this version is deployed. A shelf page sends that shelf's whole catalogue to the browser, which sorts and filters it there (R-84).

**Tests.** pgTAP `46_store_shop_photos` (30); Vitest `store-shop` (6) and `product-import` (11); e2e `store-site` (12), `joint-checkout` (5) and `a11y` (the Store's home, a category, search, a product and sign-in).

## ADR-102 — The display's cards: the pickup time first, To make, and text size

**Status: Accepted (owner request, 2026-12-23). Built and verified (e2e `kds` 10/10, 2026-12-23). Amended by ADR-103: the List view is gone, so what this says of the list no longer applies.** Refines ADR-059 and ADR-095 in how a screen looks. What a screen can do and the data it receives are unchanged (ADR-028).

**Context.** The owner asked for clearer cards and a better left side of the top bar: red and green as the old Makola app used them, A− and A+ and a To make list as in their order screen reference, the pickup time on top of a card instead of the order number, and less text. They chose the design from drawings before any code changed.

**Decision.**
1. **Top bar.** MAKOLA in red with the division (KITCHEN or STORE) in small green letters under it, then the screen's name. "Live" and the seconds since the last check have fixed places, so a changing number moves nothing. Two new tools: **To make** (on the Store, **To pack**) and **A−** / **A+**.
2. **To make** opens a list beside the board of everything still to make on this screen, added up by item and by size, largest first. It counts waiting and in-progress orders only: scheduled, ready and cancelled orders and ticked lines are left out (`lib/kds/ticket.ts`, `toMake`). Under 700px it covers the board.
3. **Text size** has six steps, from 85% to 175%, for the cards, the list and To make.
4. **Each screen remembers** its text size and whether To make is open, in the browser's storage (`mk-kds-text`, `mk-kds-totals`, `lib/kds/prefs.ts`). Nothing about orders is kept there, and never a token. When storage is blocked, the choice lasts for the visit.
5. **Cards.** The top line is the **pickup time**, large ("10:30 AM"), with the day when it is not today ("Tue 4:01 PM"). An ASAP order shows when it reached the screen plus its preparation time. The customer and the order number follow in small type. The badge keeps "Just now" and "14 min ago", counted from when the order reached the screen. The items sit in one thin grey box: each line is the name, with the amount at the right ("1 Regular", "2 Large"), not a number in front. The meta line (Online · Pickup · Unpaid · pay at pickup) is gone. On the Kitchen, the other part of a mixed order is one line, "Store part: 2 items"; the Store still says how far the Kitchen part is.
6. **Colours.** At the two timings in the Kitchen settings, the pickup time and the badge turn amber, then red, and the card's thin outline turns soft amber, then red, as before. A ready order's time is green. Cards have no coloured bars.
7. **Upright and narrow screens.** When the columns stack, the cards in a row share one height: the items box keeps its size and the buttons sit at the foot. In the list, the buttons stay side by side, and under 900px the Status column is hidden because the buttons show the state.

**Not changed.** The buttons' actions, realtime as data-free signals with a refetch, the timings and who may do what.

**Tests.** Vitest `ticket` and `packing` (15); e2e `store-display` (2) on real Kitchen and Store screens, with pictures checked at 1440×900, 1024×768, 768×1024 and 1080×1920 in both views. e2e `kds` (10) passed on 2026-12-23 with the owner's yes (it resets an account's authenticator).

## ADR-103 — Day tabs on the display, and Kitchen orders that move along by themselves

**Status: Accepted (owner request and decisions, 2026-12-23). Built and verified (e2e `kds` 10/10, 2026-12-23).** Amends ADR-102 (no List view), ADR-052 (no deadline at an outlet with automatic status) and the display's upcoming orders (0019: the next 4 hours become the next days).

**Context.** The Kitchen has few orders, and the cooks rarely have time to press Accept, Start and Ready, though the food is being made. Customers then see an order stuck at "Placed". The owner asked for one switch in Admin that moves orders along by themselves, and for day tabs on the display in place of Board | List, as in their order screen reference.

**Decision.**

1. **Day tabs.** The top bar shows Today, Tomorrow and the next two days ("Fri 25"), in the outlet's time zone, each with its open orders. They form one radio group, and the arrow keys move between them. Each tab keeps the three columns, which open at their top with a short fade. An order already sent to the kitchen is on Today, whatever its pickup day, so nothing the cooks must act on hides on another tab. A scheduled order not yet sent sits on its own day, as a card without buttons under "Scheduled" in the first column. The board now sends scheduled orders up to the end of the fourth day; before, it sent only the next 4 hours (`kds_scheduled_lead_minutes`, which the board no longer uses).
2. **No List view.** The Board | List switch is gone, and so is the Layout choice in Admin → Devices. The saved `layout` stays in the database and is ignored.
2a. **To make and History open over the board** (owner request): a soft backdrop; Escape or a tap outside closes them, and focus returns to the button. History is a card in the middle. To make slides in on the right like Admin's side panel, under the top bar, so the day tabs stay in reach, with **Print** in its footer. To make follows the day tab: on Today, what is in the kitchen now; on a later day, that day's scheduled orders, to plan the prep. **Print** prints the summary alone (the outlet, the screen, the day, the time and the totals) through the browser's own print dialog. This is a person printing a page, not a print job: kitchen tickets still go only through `route_print_jobs` (ADR-030). To make is no longer remembered open (ADR-102 §4); the text size still is.
2b. **One button per card** (owner decision): always the next step, full width. The Kitchen's steps are Accept, Start, Ready, then Served where the screen may hand over; an order with nothing to cook (drinks) skips Start. The Store's are Start packing, Packed, then Hand over. Undo is a small underlined link under the button while its 5 minutes last, not a second button. The permissions and the steps the database allows are unchanged.
3. **Automatic status** (`division_locations.auto_progress`; Admin → Ordering → Automatic status; Kitchen only; `settings.edit`; audited). Where it is on, a job every minute (`private.auto_progress`):
   - accepts a new order at once (a scheduled one when it is released);
   - moves it to Preparing 5 minutes later;
   - moves it to Ready 30 minutes before the chosen pickup time, or for an ASAP order at the quoted time (when it reached the kitchen plus the preparation time);
   - stops for an order a person has undone, and for a card order not yet paid (ADR-074).

   Staff can still move any order by hand. A cancel is never automatic.
4. **What the customer sees.** A part that is ready early still shows Preparing to the customer until its pickup time (`fulfillment_groups.announce_at`). The ready email is sent then, too. Staff see Ready at once.
5. **Collection.** Paying at the till counts as collecting, because Kitchen customers pay at the Store's cashier:
   - paid while Ready, the order is collected at once;
   - paid before it was ready, it stays on the screen with a **Paid** tag and is collected at its pickup time.

   If nobody marks it collected an hour after pickup, it is marked **Unknown** (`unknown_at`, event `collection_unknown`). It then leaves the display and shows on Admin → Orders as "Not marked collected". Nothing is cancelled by itself there: the "Not collected" deadline (ADR-052) does not run at such an outlet. A till payment still closes an Unknown order.
6. **Managers settle Unknown orders** (`api.resolve_unknown_order`, `orders.cancel.after_accept` at the outlet). **Collected** completes it, and an unpaid amount stays owed in the till's Unpaid list. **Did not come** cancels it as Not collected, keeps the charge and voids a pending payment. Once an order is Unknown, every change of its status needs that permission (migration 0095); only the system's own jobs are exempt. Kitchen staff, a display and a customer cannot change it, even with the ordinary Picked up button.
7. **Admin's order page** says, for a ready order at such an outlet, "Paying at the till marks it collected. If nobody does, a manager decides an hour after pickup", in place of the Collect-by line (0096).

**Not changed.** Orders are still created only by `api.place_order`. Print jobs are routed as for a staff step (`on_accept`, `on_ready`). Realtime stays data-free signals. The Store has no automatic status.

**Consequences.** Migrations 0093 to 0096 must be applied before this version is deployed. On a live Kitchen, turning the switch on moves every open order at once: accepted orders go to Preparing, and orders past their time go to Ready. Automatic Ready says only that the time has come, not that the food is done (R-85).

**Tests.** pgTAP `47_kitchen_auto_progress` (46), with `12_devices_kds` and `15_outlet_settings` updated; Vitest `days` (6) and `order-status`; e2e `store-display` (2) and `admin-devices` updated. e2e `kds` (10) passed on 2026-12-23, with the one-button cards.

## ADR-104 — The Store keeps the marketplace's header

**Status: Accepted (owner request, 2026-12-23). Built.** Replaces ADR-101 §1. The rest of ADR-101 (cards, pages, brands, photos) stands.

**Context.** Groceries on the marketplace opened the Store, but the Store showed its own header ("Makola Store", a grocery search, its own links), and its logo led to the Store's home. So a press on the logo kept the customer in the Store instead of taking them back to the marketplace. The owner wants the marketplace to be the shell, and the Store to grow inside it step by step.

**Decision.**
1. **One header and one footer** (`app/landing/_components/MarketChrome.tsx`: `MarketHeader`, `MarketFooter`) are used by the landing page and by every Store page (`StoreFrame`). They are the same on both: the logo "Makola Marketplace", the marketplace search (everything sold online), Browse, the account menu, the cart, the links Restaurant, Groceries, Market favorites and Visit us, the pickup address, and the marketplace's footer.
2. **The marketplace's links lead back to it.** On the landing page they are written as before (`#`, `#products`, `/faq`), so the page and its visual baselines are unchanged. On the Store, the logo, Browse → Home, the `#` anchors and the legal links are the landing page's absolute addresses (`getAppUrl("landing")`).
3. **The Store's own navigation leaves the header for now:** All categories, Shop all, On offer and the category links. The home's category tiles and shelves still lead to every page, and `/shop`, `/category/<slug>` and `/search?q=` still work. As the Store grows, its navigation comes back inside its pages, never as a second header. `CategoryMenu` and `StoreSearch` are kept for that, unused.
4. **The Store's main page is the whole shop** (owner request, same day). Groceries on the marketplace opens `store./`, which shows what `/shop` shows: All groceries, with Categories, Price, Brand and Show at the side, and Sort by (`components/store/AllGroceries.tsx`, used by both). The filters keep the page's own address (`/?sort=…`). The first home (banners, Shop by category tiles, a shelf per category) is no longer routed; it is kept as `components/store/StoreHome.tsx` for when the Store's home is built again. Until then the Store's banners and its category photos are not shown to customers, though Admin still sets them. The landing page's Store category tiles open `/category/<slug>` instead of the old home's `/#<slug>` shelves; old `/#<slug>` links open the whole shop.

**Not changed.** The Kitchen keeps its own frame (ADR-084 §1; until ADR-105, the same day). The cart, the checkout, prices, stock and permissions.

**Tests.** e2e `store-site`: Groceries opens the whole shop at `/`, the same as `/shop`; every Store page has the marketplace's header, its logo goes to the marketplace, the header search finds groceries; `landing-behaviour`, `landing-visual` and `hosts` unchanged and passing.

## ADR-105 — The Kitchen in the marketplace's header, with its cart

**Status: Accepted (owner request, 2026-12-23: "keep the header from the marketplace … just like store looks like … the cart will work just like the store"). Built.** Replaces, for `kitchen.`, the frame of ADR-041, ADR-049 §7 and ADR-084 §1. Extends ADR-104 to the Kitchen.

**Context.** The marketplace and the Store shared one header and one cart panel, and the Kitchen had its own: another logo, a dishes-only search, shortcut buttons, an account row in the sidebar, a cart column that was always open, and a tab bar on phones. The cart was already the same one (`mk-cart`), but it looked and worked differently.

**Decision.**
1. **One frame on all three customer sites.** `KitchenFrame` draws `MarketHeader away`, the page and `MarketFooter away` on the menu, sign-in and account pages.
2. **One cart.** The always-open Order Cart column, the floating "View cart" and the phone's tab bar are gone. The header's cart button and its panel do the work, as on the Store. The card that confirms an added dish has **View cart**, which opens the panel.
3. **The Kitchen keeps what is its own**, inside the page: the Makola Deli wordmark (taken out the same day, ADR-106), the dish categories down the side, the till's dish cards with the round +, Popular and Favorites, and the dish window with sizes and options. The till is not changed: a cashier needs the cart open all the time.
4. **The search is the marketplace's.** It covers dishes and groceries; a dish opens on the menu. The menu no longer has a filter field, and `/#search` and `/#cart` are no longer read. `/#<category>` and `/menu/<slug>` work as before, and `/#favorites` is now kept in the address.
5. **The page scrolls**, not a panel inside it. The categories stay beside the dishes. A category chosen from further down starts in sight, and a short one keeps the scrollbar, so nothing shifts.
6. **The address is a link to Google Maps on the Kitchen.** The map window needs `frame-src www.google.com`, which SECURITY §5 allows on the main site only. The rule is not widened here. (Changed the same day: ADR-106.)
7. **The sign-in window's terms and privacy links** go to the marketplace from every site (`AccountMenu` takes `marketUrl`). On the Store they led to `/terms` on the Store's own address.

**Not changed.** Prices, availability, `api.place_order`, the checkout and the cart cookie.

**Consequences.** `KitchenShell`, `KitchenTopBar`, `KitchenCart` and `KitchenTabBar` are removed, with the Store's branches in the menu (unused since ADR-101) and `shopSections`. Customers no longer see the whole order while they add dishes; the header shows its total and count.

**Tests.** e2e `kitchen-register` rewritten; `cart-helpers.ts` reads the header's cart for every spec that orders from the Kitchen.

## ADR-106 — The map window on the Kitchen and the Store, and one "added" card

**Status: Accepted (owner approval and requests, 2026-12-23). Built.** Amends ADR-105 §3 and §6.

**Context.** The marketplace's header and footer, with the shop's address, are now on all three customer sites, but Google's map could be framed on the main site only. On the Kitchen the address was a link that left the page; on the Store the map window opened and the browser refused the map inside it. The owner also asked for one logo on the Kitchen, and for the Store to confirm an added product as the Kitchen does, for longer.

**Decision.**
1. **`frame-src https://www.google.com` on every customer site** (`proxy.ts`: `maps: audience === "customer"`). Staff sites are not changed. Everything else about the map stays: no key, sandboxed, no referrer, no Google script, and nothing is asked of Google until a visitor opens the window.
2. **The Kitchen opens the map window** (`LocationMapProvider` in `KitchenFrame`), like the marketplace and the Store.
3. **One logo.** The Makola Deli wordmark leaves the Kitchen's menu; the marketplace's logo in the header is the only one. The till keeps it.
4. **One "added" card** (`components/storefront/AddedFlash.tsx`) on the Kitchen and the Store, with **View cart**. On the Store it follows the card's **Add**; the product page keeps its own "n in your cart · View cart" line.
5. **It stays 15 seconds.** It goes sooner when it is closed, when a window such as the cart opens, or when the product is taken out again. Another add takes its place, so there is never a stack. Problem messages stay 6 seconds.
6. **It comes out of the header's cart** *(owner request, 2026-12-24; at the foot of the page before)*, on both sites, and the Store's problem messages use the same card.

**Tests.** e2e `security` (the rule per site), `kitchen-register` and `store-site` (the map in its window; the card's 15 seconds and its ways out); Vitest `csp` unchanged.

## ADR-107 — Settings for what the divisions share, and customer sites that follow Admin

**Status: Accepted (owner approval, 2026-12-23: "yes. i hope there is no overlapping information from business pages"). Built.** Amends ADR-075 (the page called Business), ADR-077 (R-46) and ADR-081 (where sales tax is). No migration.

**Context.** Administration → Settings was still marked Soon. What it was meant to hold had been built on other pages: the phone, address, time zone and sales tax beside one division's opening hours, and the till rule inside one division's Ordering, though all of them are the location's. Separately, the customer sites did not read any of it: the phone, address and hours in the header, footer, map, FAQ and legal texts were written in code, so a change in Admin reached the checkout but not the pages.

**Decision.**
1. **Settings (`/platform`) is open**, for the admin only (`admin.platform`, with the authenticator code). It holds **Contact and address**, **Sales tax**, **Region** (time zone, currency) and **Tills** (Registered tills only).
2. **Each setting is on one page.** The page called Business is renamed **Opening hours** (owner request, the same day), with the week under **Weekly hours**. It keeps a division's opening hours and special days; Ordering keeps its order rules. Nothing shared is left on them, not even read-only.
3. **The database rules are not changed.** `api.save_location_details` and `api.save_till_registration` still ask for `settings.edit` at every outlet of the location, and sales tax for `platform.manage`. The page and its server actions are stricter: `admin.platform`.
4. **The customer sites read the shop from the database** (`lib/shop`): `getShop()`, once per request, with the publishable key and columns any visitor may already read. It feeds the header, the footer, the map window, the FAQ and the contact lines of the legal texts (`{address}`, `{phone}`; the wording is never generated).
5. **Hours.** The Kitchen's site shows the Kitchen's hours and the Store's site the Store's. The main site is open when either is; its footer prints one list, or one per division when their weeks differ. The open line follows special days too.
6. **If the database cannot be read**, the page still renders, with the details the business opened with (`FALLBACK_SHOP`).
7. **Left out:** the business name (part of the design and the legal texts) and the order prefix (part of every order number).

**Tests.** Vitest `lib/shop`, `content/reader`, `admin-nav`; e2e `admin-settings`: a manager has no Settings; a new phone and address reach the three sites and the terms; hours and special days reach the header and the footer; sales tax. That spec now makes `kmanager` an admin for those tests, so it no longer removes the `admin` account's authenticator.

## ADR-108 — Assets: the register, moves that split groups, costs kept to those who see them

**Status: Accepted (owner decisions, 2026-12-23). Stage A1 (the register) built 2026-12-23, A2 (service) and A3 (labels and room checks, ADR-128: migration 0136, pgTAP 66) built 2026-12-24; A4 (import and reports) to come.** Migrations 0097 and 0098 (0104 and 0105 reserved for A3 and A4; 0099 was left unused when the till's 0100–0101 were applied first); pgTAP 48 and 49 (50 reserved). Made from the behaviour of the owner's IBMS asset module, re-implemented for Makola: no IBMS code was copied.

**Context.** Admin → Facilities → Assets and Maintenance were marked Soon. The owner asked for the asset module "powerfully, and with great standard", from what IBMS does. IBMS keeps every piece of equipment with its place, keeper, papers, service and room checks; it also had weak spots this module must not repeat: a split copied the serial number, the quantity could be typed down, taking a repair back did not restore its plan's due date, retired assets showed up in room checks, warranty windows differed between screens, and records could be deleted for good.

**Owner decisions (2026-12-23).**
- **Managers run it.** The admin and the location manager do everything; Kitchen and Store managers view, add and change, move, log service, check rooms and see costs, but do not retire; division staff view, move and check rooms; a viewer views; cashiers see nothing.
- **An estimated value**, beside the price paid, with the gain or loss when an asset is sold. Marked as an estimate: the accountant's books decide.
- **Service plans and a log of repairs and services.** No problem reports.
- **Room checks scan with the camera on every device**, iPhones and iPads included (a small barcode reader loaded on that page only).

**Decision.**
1. **Permissions** (location scope, module `assets`, all on Admin): `assets.view`, `assets.edit`, `assets.move`, `assets.check`, `assets.costs` (sensitive) and `assets.retire` (sensitive, authenticator code). They are given to the roles as decided above. The workspace `admin.assets` ("Assets and maintenance", `/assets`, sort 65) opens with `assets.view`. Facilities → Assets links to it, and since A2 Facilities → Maintenance (`/maintenance`) too.
2. **One entry per thing, or per group of identical pieces** (20 chairs). Every entry gets the next tag, `A-0001` onward, never reused. A tag can have gaps, because a number is taken even when the save is later undone. **Moving or retiring part of a group splits it:** those pieces become a new entry with its own tag and history, `split_from` the old one, which keeps the rest. A split keeps the photo and, on a move, the service plans. It does not copy the serial number, and a retirement does not copy plans. A group's quantity only grows by editing; fewer pieces are a retirement.
3. **A move is the only way to change** where an asset is (location, place, division, person). Every move is an append-only `asset_moves` row. Moving to another location needs `assets.move` at both. Only what changes must be in use, so an asset can stay in a place that has been switched off until it moves.
4. **Costs never reach those without `assets.costs`.** No asset table is granted to anyone: everything is read through `api.*`. Each function leaves the price, the value, repair costs and amounts received out for those without it, and so do the history (audit rows keep money under `costs`, which is stripped) and the CSV export. Receipts and invoices are refused to them on upload and on reading, in the database and in the storage policy. An editor without costs keeps the stored price: the database never overwrites what the person cannot see.
5. **The estimated value** is straight-line in whole months, from the price (each × quantity) to the category's "left at the end" share over its useful life. An asset may set its own useful life. A retired asset is valued on its retirement day, and a sale shows `received − value` as a gain or a loss. Without a price, a day bought or a useful life, there is no estimate.
6. **Retiring** (sold, given away, scrapped, lost, stolen) needs a day (not in the future, not before purchase) and a reason; the amount received is kept only when sold and only from someone who sees costs. A retired asset keeps its history and papers, cannot be changed or moved, and can be **brought back** (in storage) with a reason. **Nothing is deleted:** the module's site tables refuse `DELETE`, and moves and scans also refuse updates.
7. **Places** are a location's rooms and areas, unique by name there in any case. **Categories** (eight to start, with useful lives) and **suppliers** are the business's (suppliers have their own page under Inventory since ADR-110, no longer in Setup). All three are switched off, not deleted (*a supplier nothing names may be deleted since ADR-126*). A place that still holds assets, or has a room check going on, cannot be switched off.
8. **Photos and papers** go to the private bucket `asset-files` (4 MB; WebP and PDF): `assets/{asset}/{uuid}.webp` for the photo, `assets/{asset}/files/{uuid}.{webp|pdf}` for a paper. A photo goes through the product photo intake. A paper is kept as sent when its first bytes are `%PDF-`, otherwise it is decoded and re-encoded to WebP at up to 2400px. The storage policy lets `assets.edit` upload for assets that are not retired. They are read through 10-minute signed links that the read policy decides. A paper is taken off with a reason and stops opening; its row stays.
9. **The register** follows the products list: four overview cards over the list (assets, service due within 30 days, in repair, warranty ending within 60 days; owner request 2026-12-24, replacing tabs; each links to the same choice as the Show filter), a Show filter beside the others (all, service due, in repair, warranty ending, no place, retired), a search where every word must match, category, place and division filters, sortable columns and pages of 50, all in the address and done by the database. A typed or scanned label (`A-12`, or a label's link) and Enter opens the asset. **Export** writes the filtered list as CSV, with purchase and value columns for those who see costs; cells a spreadsheet would run as a formula are made harmless. **One asset** follows the order page: Details, Value, Service and History on the left; Photo, Where it is, Papers and Group on the right; Move, Retire, Bring back and papers in the side panel; Edit opens the editor. **Setup** (Facilities → Setup, `/assets/setup`; it was Places and categories) switches between Places, Categories and Suppliers.
10. **Sync (ADR-022):** places, categories and suppliers belong to the cloud. The asset tables belong to the site, like orders.
11. **Still to come.** A2: plans (every n days, weeks, months or years), logging, correcting and taking back repairs and services (a take-back restores the plan's due date), and the Maintenance page. A3 (built 2026-12-24 as ADR-128, on Avery sheets; no rolls): QR labels and room checks. A check snapshots the list when it starts and leaves out retired assets; anyone can join one that is open; scans are idempotent; things found that belong elsewhere can be moved in. The camera uses `BarcodeDetector`, with a WASM reader for iOS; the admin host's CSP gains `'wasm-unsafe-eval'` for that page only. A4: an all-or-nothing CSV import, and reports by place, division and category, service due, repairs by asset, warranties ending, retired and room checks. 0098 also gives the list the cost columns, so the export no longer reads each asset.

12. **Service as built (A2, 0098, 2026-12-24).**
    - **Plans** (`api.save_maintenance_plan`, `assets.edit`): what is done, every 1–999 days, weeks, months or years, the next due day and who usually does it. Two plans of an asset in use never share a name. A plan is paused, never deleted.
    - **Logging** (`api.log_maintenance`, `assets.edit`): a repair or a service, the day (not to come, not before the asset was bought), the work, a supplier or a name, and the cost (only from someone with `assets.costs`). A repair is never under a plan, and a paused plan cannot be logged against.
    - **A service under a plan sets its next day** to the day done plus the interval, as `private.service_after` counts it (a month after Jan 31 is the end of February). Only the latest service of a plan does this: one logged late for an earlier day leaves the plan.
    - **The asset's status can change with the log** (a repair logged when it comes back sets it back in use). That needs the asset's version, so a status is never changed on a stale page.
    - **Correcting** (`api.correct_maintenance`) changes the day, the work, who did it and the cost, never the kind or the plan (take it back and log it again for those). A new day for the service that set its plan moves the plan with it. A cost the person cannot see is never overwritten.
    - **Taking back** (`api.take_back_maintenance`) needs a reason, and the record stays, struck through. When the plan's day is still the one that service gave it, the plan goes as if the service had never been logged: an interval after the latest service of the plan that still stands, or with none left, the day the plan had before these services, going back past every one taken back. A day set by hand since is left alone.
    - **The Maintenance page** (`api.maintenance_list`, `assets.view`) has Due (within 30 days, late ones marked), In repair, Log and All plans. The log can be filtered by kind, period and supplier, and its total cost is shown to those with costs. Logging there opens the same panel as on the asset's page, with the asset read fresh.
    - **The asset page** lists its plans and its latest ten repairs and services, with Correct and Take back. A paper can be about one of them. The history describes plan changes and corrections, without money for those without costs.
    - **The list gives costs** (price, paid, useful life and estimated value) to those who see them, so the export reads only pages of the list (R-109 closed).

**Tests.** pgTAP `48_assets_register` (70: roles and workspace, places and suppliers, adding, costs hidden, the estimated value, stale and forbidden changes, partial moves and retirements, history without money for staff, search and labels, places that hold assets, papers and the storage policies); `00`, `06` (the new workspace in every role's list) and `25` (the new api-only tables). `49_asset_service` (54: plans, logging, out-of-order services, the status with a repair, costs kept from an editor without them, corrections, chained take-backs, the Maintenance lists and the list's cost columns). Vitest `lib/admin/assets` (21). e2e `admin-assets` (12, project `assets`): `kmanager` is made an admin for the spec, as in admin-settings, so the owner's `admin` and `gmanager` authenticators are never reset.

## ADR-109 — The tender window: one sale, several payments, and EBT SNAP switched off until the shop may take it

**Status: Accepted (owner, 2026-12-23: three drawings of the window; "when a cashier hits tender, it opens"; EBT SNAP "build it, off for now"; Direct pay is "Zelle, Cash App and similar").** Amends ADR-096 points 2, 7 and 8 (the cash keypad, Card and Cash stood beside the sale) and brings split tender forward from Phase 6 (M6.2).

**Context.** Money was typed beside the sale, one payment paid all of it, and only cash and card existed. Customers pay with a card and some cash, with a check, or by sending the money from a phone, and two people share a bill. The owner drew one window for all of it.

**Decision.**
1. **One red button, Tender, opens the payment inside the till** (`TenderWindow`). ~~It filled the screen.~~ Since 2026-12-24 (owner: "too big … implement it while maintaining our shell") the top bar and the sidebar stay, and it stands in place of the page, in Checkout's own two cards and sizes; Accept is exactly where Tender was. The shell goes on working: a category, the search, Orders or the switch leaves the payment and does what was tapped. It holds the balance, the payment types (four, and EBT SNAP once it is on), banknotes to tap (or a keypad in the same place), what was tendered, the change, and **Exact · Return · Accept**. The same window pays a sale in Checkout and an earlier order, from Orders and from the sent-order card on either side of the till. The keypad beside the sale is now only for a quantity or a weight.
2. **Tenders wait in the window; nothing is saved until together they cover the total.** Then the sale and all its payments are saved in one transaction. An amount smaller than the balance is taken as one part and the balance goes down. Leaving with money in the list asks first, whichever way it is left. The lock covers it and keeps it.
3. **The server decides** (migrations 0100 and 0101). `api.sell_at_counter(order, tenders)` replaces the three-argument version, and `api.record_counter_tenders(order, tenders)` pays an earlier order. Up to ten tenders; together they must be exactly what is owed; only cash may be more than its part, and gives change once; a refused tender leaves no order behind. The retry key is still per sale (ADR-096), so a lost answer never takes money twice. `api.record_counter_payment` stays for Admin.
4. **Check and Direct pay are recorded, not processed.** The cashier has the check, or sees the money arrive, then accepts. Choosing one asks at once for what is written down about it (owner, 2026-12-24; migration 0102): a check's **number** and the **phone number** of who wrote it (filled in when the sale has a customer's); for Direct pay the **app**, its **reference number** and its **receipt number**. They are kept in `payments.reference`, `payer_phone_e164`, `sent_with` and `receipt_number`, and shown on the order in the till and in Admin. The database refuses them on any other payment type, so a card number has nowhere to go; the phone number is left out of the audit log. **Skip** is there for a payment without them: nothing is compulsory, so a missing number never holds up a sale.
5. **Split** (More menu) divides what is left between two and six people. Each share is filled in, and a person's cash gives them their own change.
6. **EBT SNAP is built and off, and while it is off the till does not show it** (owner, 2026-12-24). It needs the shop's own USDA authorisation and an EBT terminal (R-113). Admin → Store → Ordering has the switch, which stays shut until groceries are marked. **Mark tax-free groceries** marks a start, and each Store product has **EBT eligible**. The database lets SNAP pay only for marked Store items sold at that outlet's till, never for food the Kitchen prepares, never online, and never for an earlier order.
7. **What SNAP pays for has no sales tax** (7 CFR 272.1). Its amount goes to the eligible lines with the highest tax first, and `order_items.snap_cents` keeps it per line. So it must be taken before other payments: it changes the total. `api.place_order` records the SNAP payment itself, so no order can have the tax relief without the payment.
8. **The keyboard works as well as the finger:** digits, Backspace, Delete, Space for Exact, Enter for Accept, Escape for Return. A scan while the window is open changes nothing and accepts nothing.

**Not included.** A card, check or EBT machine that talks to the till, the drawer, receipts, EBT Cash, and refunds of counter payments (M6.3, M6.4).

**Consequences.** Migrations 0100 to 0102 must be applied together with this version of the app: the old till calls a function that no longer exists. The lock is now a native dialog, so it covers every open window. Reports list the new types by themselves; each payment is shared over an order's divisions by their totals, SNAP too, although it paid only for groceries (R-115). `payment_allocations` is still not needed.

**Tests.** pgTAP `51_tenders` (48), `41_sell_at_counter` (24) and `15_outlet_settings`; Vitest `tender.test.ts` (12); e2e `pos-tender` (10: the details asked for and kept, the shell stays in place and leaves the payment, seven screen sizes, notes, keyboard and scanner, a sale paid four ways, a split, the More menu, a lost connection, the lock, EBT off and on, axe), and `pos-checkout`, `pos`, `till-mixed` and `store-admin` (the EBT switch and marks) follow the window.

## ADR-110 — Suppliers: one list for the stock and the assets, and receipts that say who they came from

**Status: Accepted (owner, 2026-12-24: "let us build the inventory suppliers").** Amends ADR-080 (suppliers were later) and ADR-108 point 7 (suppliers were in Facilities → Setup).

**Context.** The asset register had just made `suppliers`, listed inside its Setup page. Receiving stock could keep a cost and a note, but not who it came from, although `inventory_movements.supplier_id` had stood empty since 0005. A second list for stock would have been the same businesses twice, and the owner wants no information kept on two pages.

**Decision.**
1. **One list, `public.suppliers`, on one page: Admin → Inventory → Suppliers** (`/suppliers`). It left Facilities → Setup. The asset pages still choose from it.
2. **Who:** `inventory.view`, `inventory.receive` or `assets.edit` opens it. `inventory.receive` or `assets.edit` adds and changes suppliers, without the authenticator code: whoever takes a delivery may add the business that brought it. A location manager without stock sees the suppliers and nothing about receipts. Those who only look at assets do not see the page.
3. **Receiving names the supplier** (Stock levels → Receive; *a whole delivery at once since ADR-112*). It is optional, and starts on the supplier the item last came from there. One switched off cannot be chosen, and the database refuses it. Only a receipt can have a supplier (a check).
4. **A supplier's page** shows what came from it, by item (last day, quantity and cost) or delivery by delivery, only for the person's own outlets, and how to reach it. The Store's manager never sees what the Kitchen bought or paid.
5. **Nothing is deleted.** A supplier no longer used is switched off and keeps its history. *Since ADR-126 one that nothing names yet (added by mistake) may be deleted.*
6. **Sales are untouched.** `private.apply_movement` got a nine-argument form that takes the supplier; the eight-argument one every sale and return calls keeps its signature and calls it.

**Not included.** Purchase orders, receiving a whole delivery at once, prices agreed with a supplier, supplier item codes, and correcting a receipt (R-117). Purchase orders and Transfers stay "Soon" *(built since: ADR-115, ADR-119)*.

**Consequences.** Migrations 0106 and 0107 (its index) go live before this version of the app. Stock received before them has no supplier.

**Tests.** pgTAP `54_suppliers` (34: who sees and changes them, receiving, the history, one supplier, the other division kept out, the audit log). Vitest `suppliers.test.ts` and `admin-nav.test.ts`. e2e `admin-suppliers` (4, project `suppliers`, as `kmanager`), and `admin-assets` adds its supplier on the new page.

## ADR-111 — The customer's screen: a second window of the till, and the shop's Zelle code on it

**Status: Accepted (owner, 2026-12-24: "stores usually have second screens", pictures of its four moments shown first, then "Build it").** Brings the customer-facing display forward from M6.6, and adds to ADR-109 point 4 (Direct pay).

**Context.** Customers who pay with Zelle need the shop's code to scan. A shop's till usually has a second monitor facing the customer. The bank gives the shop its Zelle code as a picture; the code holds no amount, so the customer types it.

**Decision.**
1. **It is a second window of the till's own browser**, `/customer-screen` on the POS host, moved once to the monitor plugged into the till. It is not a paired device: nothing to register, and it works at the speed of the till. The cashier opens it from the account menu (**Customer screen**), and its corner button fills the monitor.
2. **It has no session, no token and no database.** The till sends it each view over a `BroadcastChannel` (`lib/pos/customer-screen.ts`), which only windows of the same browser and address hear. So the page is public and shows a welcome to whoever opens it, and a sign-in page never faces the customer.
3. **Only what this customer may see is sent:** items, options, prices, the totals, what was paid and the change. Never a staff name, a note, another order, or a call-in order. The till locked, signed out or closed: the welcome.
4. **Four moments:** a welcome; the items, the newest on top, beside the total; **Pay with Zelle** with the code and the amount to enter (in a split, only that part); **Thank you** with the change. The total never changes its place. Thanks stay until the next item, or one minute.
5. **The code shows the moment Zelle is chosen**, before the cashier writes its numbers down, because the customer pays first. Without a code in Admin the screen says the amount alone.
6. **The code is set in Admin → Settings, by the admin only** (`platform.manage`, with the authenticator; a manager of both divisions cannot). Whoever changes it decides where the money goes, so it is kept in the database (`location_pay_codes`, 0103) and not in a storage bucket, and each change is in the audit log with a fingerprint of the picture. The picture must be the square code alone; it is re-encoded without loss, and its border is cut off.

**Not included.** Knowing that the money arrived: the cashier looks before Accept (R-116). Cash App and Venmo codes (the table and the functions take them already). Adverts on the welcome (after launch). A tip or anything to tap.

**Consequences.** Migrations 0103 and 0110 (the table's owner, ADR-076) go live before this version of the app (the comments in 0103 say ADR-110, the number planned for this decision before Suppliers took it). The till's browser must allow pop-ups for the POS address. Two tills in one browser would share one customer's screen; a shop's till is one computer.

**Tests.** pgTAP `52_pay_codes` (17). Vitest `customer-screen.test.ts` (6: what is shown and what never is, and the two windows). e2e `pos-tender` (the four moments beside the till, a split, the total's place, three monitor sizes, the till closed, axe) and `store-admin` (the code uploaded, a whole screenshot refused, removed, and no page for a manager).

## ADR-112 — Receive items: a whole delivery with its scanned invoice, paid later

**Status: Accepted (owner, 2026-12-24: Stock with a History button and a Receive items button; "a person with access to receive stock will simply choose a supplier, scan their invoice, record what they brought, and submit. This way, manager can later do payment"; "if you look at ../ibms, the receiver also scans the invoice").** Replaces ADR-080's one-item receiving and ADR-092's history page. Comes before purchase orders and transfers.

**Context.** Stock came in one item at a time, with nothing of the invoice kept and no record of what was owed. Whoever stands at the door knows what arrived; what it cost and when it is paid is the manager's work. The owner's own system IBMS already divides it that way. Its behaviour was followed and none of its code copied.

**Decision.**
1. **One page, Admin → Inventory → Stock** (`/stock`). **History** opens over the list (`?history=received` and so on), and old addresses still arrive. **Receive items** opens a panel, and its scanner opens inside that same panel. An item's own panel keeps Waste, Count and the low-stock line.
2. **The receiver does three things:** chooses the supplier (or types a new one), scans the invoice, lists what arrived. No cost, total or invoice number is asked. **No invoice came** is a switch, so a missing scan is always said.
3. **The scanner runs on the person's device.** The camera marks the page it sees; the photo is pulled straight, cleaned of shadow and can be turned or kept as photographed; up to 10 pages. Without a camera, a photo or a PDF is chosen. It is our own arithmetic (`lib/admin/paper-scan.ts`), no library and no outside service. **Nothing is read off the invoice by machine:** people list the items.
4. **Items** are found by name or by barcode (a scan adds one each time). Something that is not tracked, such as a sack of onions, is listed by its name and moves no stock (`stock_delivery_extras`).
5. **One delivery is for one outlet and goes in at once or not at all** (`api.receive_delivery`). The browser makes its id, so a second press records nothing twice. An invoice number is used once per supplier and outlet.
6. **Those who pay finish it later** from the supplier's page, with the scan in view: number, total and costs (`api.check_delivery`), then payments, in parts if need be (`api.pay_delivery`). **A payment is a record: no money moves.** A cost learned later sits on the delivery's line, because a stock movement never changes; `private.receipt_cost` gives the later one everywhere.
7. **New permission `inventory.pay`** (outlet, with the authenticator code; division managers and the admin). Without it, money is left out of what the database returns.
8. **Mistakes:** a payment is removed with a reason, and a delivery with nothing paid is taken back with a reason (`inventory.adjust`): its stock comes off and nothing is owed. Both stay on record.

**Not included.** Reading items off the invoice automatically, setting the page's corners by hand (IBMS has it), a signature, due dates, credits and returns to a supplier, one payment for several invoices, and purchase orders *(built since, ADR-115)*.

**Consequences.** Migrations 0111, 0112, 0113, 0115 (the tables' owners, ADR-076) and 0116 go live before this version of the app. The camera is allowed on `admin.` only, and browsers give it only over https, so on the local http address a photo is chosen. A page uploaded for a delivery that is never submitted stays in the private bucket (R-120).

**Tests.** pgTAP `55_deliveries` (74). Vitest `deliveries.test.ts` and `paper-scan.test.ts`. e2e `admin-suppliers` (8, with a photo and with a camera that sees an invoice lying askew), `store-admin` (receiving by pack, by weight and by barcode; the history); `admin-stock` and `admin-staff` follow the new page.

## ADR-113 — Finance, the admin's only; Payouts are the money taken to the bank

**Status: Accepted (owner, 2026-12-24: "begin building the finance section, from bottom up, report is already built"; Payouts track "money into the bank"; counter refunds are recorded too; Finance is "Admin only").** Finance → Payouts is built; Refunds, Transactions and Overview follow in that order. Amends ADR-059's Finance group: Reports keeps `reports.view`; the other four are the admin's.

**Context.** The shop takes cash, checks, direct payments (Zelle and the like), EBT and cards on its own card machine. Online card payment is built but switched off (Q-02), so there is no Stripe payout to read. What the owner needs to know is whether what the till took reached the bank, and which day's takings are still in the drawer.

**Decision.**
1. **Finance is the admin's only.** A new permission `finance.manage` (admin_only, with the authenticator code) belongs to the admin role; the pages open with `admin.platform`, and every finance function checks `finance.manage` again (`private.require_finance`). Managers keep Reports.
2. **A deposit** (`public.bank_deposits`) is one way of paying (cash, card machine, checks, direct pay, EBT SNAP), a run of the location's days it holds, the day it went to the bank, the amount, and optionally a slip number and a note. Card payments online are not deposited by hand: they will come as Stripe payouts, read from Stripe, once it is on.
3. **Set against the takings.** What the till took that way on those days (payments that went through, less refunds paid back the same way, each on its own local day; `private.daily_takings`) is worked out when the page is read, not stored, so a refund recorded later shows. The difference, deposited less taken, is shown on each row; red when short.
4. **No day counted twice.** Two live deposits of one way of paying never share a day: the function says which deposit is in the way, and an exclusion constraint holds it under a race.
5. **What waits.** Each way of paying has a card: what was taken on days no deposit covers, and since when. A card filters the list. Recording suggests the days: from the first day not deposited to yesterday.
6. **Mistakes are voided with a reason**, never changed or deleted; the days wait again. Both are in the audit log. Deposits are records: no money moves. Supplier payments are ADR-112's and are not recorded here.

**Consequences.** Migration 0114 (and 0118, which only marks two asset reads VOLATILE for `db lint`). The Overview cards move to `components/admin/Overview.tsx` and take an amount as well as a count. Stripe payouts, counter refunds (Refunds), every payment in one list (Transactions) and the Overview page are still to come (R-122).

**Tests.** pgTAP `56_bank_deposits` (41). Vitest `finance.test.ts`. e2e `admin-finance` (6), with an admin of its own (`e2e-finance`), so no seeded authenticator is reset.

## ADR-114 — Refunds: every refund in one list, and money handed back at the counter

**Status: Accepted (owner, 2026-12-24: "continue with refunds"; with ADR-113, counter refunds are recorded with the way, the amount, a reason and the authenticator code, and Finance is "Admin only").** Finance → Refunds is built. Amends ADR-074 (refunds were Stripe's only) and ADR-090 (what is due at the till).

**Context.** Refunds were online only: a manager refunds a card payment from the order, and Stripe pays it. Money handed back at the counter (cash for a cold meal, a check paid twice) was not recorded anywhere (R-80), so the day's cash came up short against the drawer and Reports never saw it. A Stripe refund that Stripe refused, or never answered, showed only on the outlet's order page.

**Decision.**
1. **One list** (`/refunds`, the admin's only, `finance.manage`): every refund of the location, newest first, with its day, order, how the money went back, the reason, who gave it, the amount and its state: **Needs attention** (Stripe refused it, or did not answer after three tries), **On the way**, **Refunded**, **Canceled**. Cards: Needs attention (count and amount), On the way, this month's refunds online, this month's at the counter; each filters the list. *(Removed by ADR-117: the Overview holds Finance's cards.)*
2. **A counter refund is a refund row** (`provider = 'counter'`), settled when it is recorded, so the sales report, the order's payment status, the points reversal and the payment's refund ceiling (`check_refund_total`) see it unchanged. It is set against **one payment the counter took** on the order (found by its number, "5217" or "MK-261224-5217") and never exceeds what that payment still holds. The money goes back **the same way, or as cash**; EBT SNAP only back to the card. A new column `refunds.method` says how it went back, so Payouts takes it off the right takings (a check given back in cash lowers the cash). A part may be named on a two-part order, so Reports gives it to the right division. Card payments online are still refunded from the order, through Stripe.
3. **The authenticator code** is entered with each counter refund (a fresh two-step proof, five minutes: `private.require_refund_step_up`), as for a Stripe refund. Every one is in the order's history (`refund_recorded`) and the audit log (`finance.refund_recorded`).
4. **A refund Stripe refused for good** is given back another way: cash, direct pay or a check, with the code. The refused one is cancelled and the counter refund replaces it (`replaces_refund_id`), keeping its kind, its part and the item it was for (the item link is unique among live refunds only). **A refund Stripe has not answered** is only tried again (same idempotency key): settling it by hand could pay twice.
5. **A refund staff choose to give is not due again.** `private.order_due_cents` no longer adds back refunds of kind `staff`: a goodwill refund lowers what the order costs. Before, a collected order with a goodwill refund (online or now at the counter) made the till offer "Take payment" for that amount. Refunds that follow a change (items taken out, a part cancelled) count as before.

**Consequences.** Migrations 0119, 0121 (a plain index for the removal link's foreign key) and 0122 (each refund's local day, for the list). The order page's refund list shows counter refunds as staff refunds. Transactions (every payment and refund as one ledger) and the Overview follow (R-123).

**Tests.** pgTAP `57_counter_refunds` (46). Vitest `finance.test.ts`. e2e `admin-finance` (+3: the page, a counter refund with its refusals and the code, the list and its card); the spec gives its own $12.00 sale back whole, so the day's cash nets to nothing.

## ADR-115 — Purchase orders: small, optional, and answered by deliveries

**Status: Accepted (owner, 2026-12-24: "we dont even do purchase order in our store, but i think it will be good to build it. probably for future use"; the small version was proposed and "Yes, build it").** Builds on suppliers (ADR-110) and deliveries (ADR-112).

**Context.** The business orders by phone and message, and keeps no record of what it asked for. A full procurement module (requests, approvals, budgets) would be work nobody needs. What helps is knowing what is still to come, and noticing when something is missing or costs more than expected.

**Decision.**
1. **Optional.** Receive items works without an order, exactly as before. Nothing asks for one.
2. **An order is one supplier's, for one outlet** (Kitchen or Store): items, quantities, the cost expected, the day it is wanted, a note to the supplier. Items are tracked ones, or anything else by its name, as in a delivery. What the supplier brought before is listed to begin with, at its last cost; what is left empty is not ordered. Numbers run PO-0001 and up; a discarded draft leaves a gap.
3. **Nothing is sent from here.** The order is printed (or saved as a PDF by the browser), or copied as text for WhatsApp or an email; the text has no costs. The person then presses **Mark as ordered**.
4. **The status is worked out, not kept:** Draft, Ordered, Partly received, Received, Closed (the rest is not coming), Cancelled. What came is counted from the deliveries that answer the order (`stock_deliveries.purchase_order_id`), so taking a delivery back opens the order again by itself.
5. **Receiving against it.** In Receive items, a supplier's only open order is chosen at once and fills the list with what is still to come; with several, the person chooses. Each line says how many were ordered; an ordered line left empty did not come. More, less or something else may arrive: it is recorded as it came. The receiver sees no costs.
6. **Prices side by side.** Where the invoice's costs are entered, the cost ordered at is shown and stands out when the invoice says something else; the order shows the invoice's cost too.
7. **Changing it.** A draft and an order nothing has come for can be changed (each save names the version it read, so two people never overwrite each other); after that it is fixed. An ordered one is cancelled with a reason, a part-received one is closed and can be opened again. Drafts are not in the audit log; everything after is.
8. **New permission `inventory.order`** (outlet, with the authenticator code; division managers and the admin) writes orders and sees their costs, as does `inventory.pay`. `inventory.view` sees orders without costs or drafts; `inventory.receive` receives against them.

**Not included.** Requests and approvals, budgets, ordering by itself at a low level, sending from the app, agreed price lists, a supplier's own item codes, and one delivery for several orders (R-124).

**Consequences.** Migration 0126 goes live before this version of the app. `api.receive_delivery` takes an optional `order_id`; the version before still works.

**Tests.** pgTAP `58_purchase_orders` (70). Vitest `purchase-orders.test.ts`. e2e `admin-purchasing` (5): drafted, printed, copied, ordered, received in two parts, another price on the invoice, cancelled.

## ADR-116 — Transactions: every payment and refund as one ledger, by the moment the money moved

**Status: Accepted (owner, 2026-12-24: "continue with transactions"; Finance is "Admin only", ADR-113).** Finance → Transactions is built. Refines F3's acceptance ("the list adds up to Reports for the same days"), which cannot hold for payments as written.

**Context.** Reports answers "what did we sell": sales by the day a part was completed, and how those sales were paid. Payouts answers "did the takings reach the bank". Neither lists the money itself: which payment came in when, by which way, taken by whom, and which went back. The owner's accountant wants that list as a file.

**Decision.**
1. **One ledger** (`/transactions`, the admin's only, `finance.manage`): every payment that went through (never the pay-at-pickup placeholder, nothing pending or failed) and every refund that went back, at the moment it happened, newest first. A refund is negative and is on the way it went back (ADR-114). Nothing is stored: the ledger is read from payments and refunds (`api.finance_transactions`).
2. **Days**, chosen as in Reports (Today, Yesterday, Last 7 days, Last 30 days, This month, Last month, Custom), at most a year; today when none are chosen. The preset is turned into days in the browser from the location's today, and the address keeps both, so a link shows the same days tomorrow.
3. **Filters:** way of paying, division (an order with a part of the division; an order of two parts shows under both and says so), and the person who took the payment or gave the refund back (a Stripe refund: who asked for it; an online payment: nobody, shown "Online"). The cards (Taken, Given back, Net) keep every filter but the type, and Taken and Given back filter by type. *(ADR-117: the cards and totals are gone, a select filters by type, and a search finds an order, reference, person or reason.)*
4. **Export CSV** gives the whole filtered range (up to the newest 10,000; more asks for fewer days): local date and time, order reference, division, type, way, by, amount as a signed number of dollars, reason and reference. The formula guard leaves numbers alone, so a refund's minus stays a number.
5. **What it adds up to.** Refunds in the range are Reports' refunds for the same days (both count a refund on the day it settled). The counter's payments and refunds are Payouts' takings for the same days (`private.daily_takings`). Payments do not equal Reports' payments: Reports counts a payment on the day its sale was completed, so an order paid one day and collected another falls on different days. Both are checked in pgTAP.

**Consequences.** Migration 0123 (the function and `payments_succeeded_idx`). The Overview (F4) reads the same figures.

**Tests.** pgTAP `59_finance_transactions` (31), on two days of 2020 at the shop's location so its real divisions and Reports can be compared. Vitest `finance.test.ts` (+3). e2e `admin-finance` (+3: today's ledger and its cards against SQL, a type card and a range in the address, the CSV).

## ADR-117 — Finance Overview: the cards in one place, and a search in Transactions

**Status: Accepted (owner, 2026-12-24: "continue with overview"; "some of the pages under finance does not need cards, since overview may have important cards"; "there is no search on transactions?").** Finance → Overview is built. Amends ADR-113, ADR-114 (1) and ADR-116 (3): Payouts, Refunds and Transactions lose their cards; Reports (ADR-078) takes Admin's shared cards.

**Context.** Each Finance page had its own row of cards, so the same figures (today's takings, refunds to see to) sat on three pages and none answered "how is the money today" alone. The Transactions ledger had filters but no way to find one order, a check number or a reason.

**Decision.**
1. **One Overview** (`/finance`, the first Finance link, the admin's only, `finance.manage`). Four cards, each opening the page that holds the figure: **Net today** (payments less refunds today, with the count of payments; opens Transactions), **Net in Dec** (this month, what went back under it; opens Transactions for the month), **Waiting for the bank** (what the counter took and has not deposited, since its first day; opens Payouts), **Refunds to see to** (refused or unanswered; opens Refunds on Needs attention). Then net takings for the last 14 days (Reports' daily chart), the month by way of paying (net, and what waits for the bank, each a link), and the 5 latest deposits with their differences.
2. **The Overview reads the pages' own functions** (`api.finance_overview` calls `finance_transactions`, `finance_payouts` and `finance_refunds`), so its figures are the pages' figures by construction. Nothing is stored.
3. **Cards stay on the Overview only.** Refunds keeps its State and Way selects. Transactions has no totals either (owner request: the list sits under its filters; the Overview has the net) and filters by type with a select. Payouts lost its cards too (owner request): its Way of paying select filters, and the Overview says what waits for the bank. Reports, which "looks old", takes the shared cards as figures (not links), Export CSV moves beside its title, its subtitle goes, and its figures and tabs are 500 like the rest of Admin. The daily chart's hover glides: a band and the tip slide from day to day, the other columns fade back (UI_UX §Reports).
4. **Transactions has a search**: an order's number ("#5217", "5217") or reference, a payment's or refund's reference (a check number), the person, or a refund's reason, within the chosen days and filters. It is kept in the address (`q`, at most 80 letters) and applies as one types (after 300 ms); Clear empties it; the CSV follows it.

**Consequences.** Migrations 0124 (`api.finance_overview`) and 0125 (`finance_transactions` takes `q`). The Transactions toolbar is one row (owner request): a small search, the days, the type, way, division and person selects as wide as their words, and Clear; the date range is no longer written out (Custom shows its dates). The e2e spec removes its own sale and refund after the run, so today's real figures are left alone (it had left one $12 sale and refund on the day of each run).

**Tests.** pgTAP `60_finance_overview` (14: each figure against the function of the page it opens) and `59_finance_transactions` (+5, the search). Vitest `finance.test.ts` (+1). e2e `admin-finance` (15: Net today against the database's sums, opening Transactions, a way of paying opening the month's transactions, the search by order number and Clear; Refunds and Transactions have no cards).

## ADR-118 — The admin chooses the color of Admin

**Status: Accepted (owner, 2026-12-24: "inside settings, can we allow admin to choose them color? right now, it is just red. maybe we can add some colors. place it in a nice row").**

**Context.** Everything strong in Admin (the one main button, the open page, the chosen tile) came from one set of red tokens. The owner wants other colors to choose from.

**Decision.**
1. **Eight fixed colors**, no free picker: red (the default), orange, green, teal, blue, purple, pink and charcoal. Each is a block of `--a-primary*` tokens in `admin.css`, and each passes the same contrast tests as the red.
2. **One color for all staff**, kept in `platform_settings.admin_color` and changed by `api.save_admin_color`: `platform.manage` with the authenticator code, written to the audit log.
3. **Only the Admin frame takes it.** The logo keeps the brand's red (`--a-brand`). The customer sites, the till, the kitchen display and the staff sign-in stay red. Errors and offline marks stay red too: they are a meaning, not the theme.
4. **Tried before it is kept.** Choosing a circle shows the color on the whole page; Save changes keeps it.

**Consequences.** Migration 0127 goes live before this version of the app. The frame carries `data-admin-color`, so whatever is drawn outside it (a portal on `document.body`) would stay red: `SidePanel` draws inside the frame. A new color needs its tokens, its line in `lib/admin/color.ts` and a migration for the list.

**Tests.** pgTAP `61_admin_color` (13). Vitest `contrast.test.ts` (every color). e2e `admin-store` (trying a color, leaving, saving, a side panel, the logo).

## ADR-119 — Transfers: stock the Kitchen takes from the Store, and the other way round

**Status: Accepted (owner, 2026-12-24: asked what Transfers is about, then "Build it").**

**Context.** When the Kitchen cooks with rice from the Store's shelf, nothing is sold, so the Store's count stays too high until somebody counts it or writes it off as waste. Waste then looks bigger than it is, and nobody can see what the Kitchen takes. The ledger has had the reasons `transfer_in` and `transfer_out` since ADR-022.

**Decision.**
1. **It happens at once.** Both divisions are at one location, so there is no request, no approval and nothing "on the way". The stock moves when the transfer is saved.
2. **Out where it is counted, in only if it is counted there.** The item leaves the stock of the outlet it comes from. The other outlet's count goes up when it tracks the item; when it does not, the transfer says "Used by the Kitchen". The Kitchen tracks nothing today, so most transfers are of that kind.
3. **Never more than there is** of an item that stops selling at zero. Items that keep selling may go below, as with a sale.
4. **Managers of the outlet it leaves** write and undo it: `inventory.adjust` with the authenticator code. Whoever may see either outlet's stock sees it.
5. **Undone, not edited.** Undoing writes the opposite movements and keeps the transfer in the list, marked Undone. It needs no reason. It may take the receiving side below zero when some was already sold there.
6. **The cost is read, not kept:** the last price paid before the transfer. An invoice is often typed in after the goods arrive, and the transfer then has its cost. It is shown to those who order or pay suppliers. A total shows only when every item has a price.

**Alternatives.** Selling to the Kitchen through the till: rejected, it would put a sale and its tax in the books. A waste reason "Used by the Kitchen": rejected, it hides the use among losses and cannot add stock on the other side.

**Not included.** Transfers between locations, which need sending and receiving and are refused by the database (R-128); recipes that take ingredients off by themselves.

**Consequences.** Migration 0128 goes live before this version of the app. `api.stock_activity` has a new kind, `transfer`, and Stock history a new list. `ItemFinder` has `stockOnly`, for a form in which an unknown name means nothing.

**Tests.** pgTAP `62_stock_transfers` (44). Vitest `transfers.test.ts`. e2e `admin-transfers`.

## ADR-120 — A bar of the Reports chart opens into its parts, and the page follows it

**Status: Accepted (owner, 2026-12-24: "when i click a bar that has month, it reveals the date within the month in the chart. and so on."). The points under Decision are the build's choices, for the owner to confirm.**

**Context.** Reports drew one column per day whatever the range: a year was 365 hairs, and one day a single column. To see when a day was busy, or which days made a month, one had to type other dates.

**Decision.**
1. **Months, days, hours.** More than 62 days are drawn as months, one day as its hours, anything between as days. A click opens a month into its days and a day into its hours. There is no year or week level: a report covers at most 367 days.
2. **The whole page follows the open period:** figures, Money, tables and Export. One page with two periods on it would need every number labelled. The range row and the chart both name the period, and the file name carries its dates.
3. **The open period is in the address** (`open=2026-12` or `open=2026-12-15`), always cut to the chosen dates. The browser's Back steps out, the Kitchen/Store filter keeps it, and a new range drops it.
4. **Last 12 months** joins the ranges of Reports, so that months can be reached without typing dates. Transactions keeps its own list.
5. **Hours come from the database** (`api.sales_hours_together`, migration 0129) by the report's own rules, on the shop's clock. The first tab is then **By hour**.

**Alternatives.** Only the chart opens, and the figures stay on the range: rejected, the page would show two periods at once. Loading every hour with the report: rejected, up to 8,800 hours for a bar nobody may open. Month totals from the database: not needed, a month is its days added up.

**Consequences.** Migration 0129 goes live before this version of the app. Orders in a month's bar are its days' orders added up, so an order whose Kitchen and Store parts were handed over on two days counts on both there, and once in the Orders figure; By day already worked that way. Within a day the hours always add up. `DailyChart` (Finance's Overview) is now a thin layer over `SalesChart` and does not open.

**Tests.** pgTAP `27_sales_reports` (87, 11 new). Vitest `report-periods.test.ts`. e2e `reports` (10, 3 new).

## ADR-121 — Finance asks for a fresh authenticator code, when the environment says so

**Status: Accepted (owner, 2026-12-24: "before anyone accesses finance module, they have to get otp on their mfa. that could last for maybe 15 minutes … set it on env so that if env don't have that value, there will be no lock").** Amends ADR-050 §7 (no second sign-in inside Admin).

**Context.** Finance (Overview, Transactions, Refunds, Payouts) is the admin's only and already needs two-step sign-in (`finance.manage`, MFA, ADR-113). The admin asked that Finance also need a code entered shortly before, so that a signed-in computer left open does not show the money. The owner wants it switchable without a release.

**Decision.**
1. **`MAKOLA_FINANCE_CODE_MINUTES`**, server only. Unset, empty or 0: **no lock**, Finance opens as before. *(Amended 2026-12-26, MAK-047: anything but a whole number used to mean no lock as well; it now stops the server at startup, through the server environment check, so a typo cannot turn the lock off.)* A whole number is the window in minutes, at most 720 (the staff session's 12-hour cap).
2. **The window counts from the session's last authenticator code**, read from the token's `amr` (`method: totp`), the same proof refunds use (`private.recent_totp`). The code typed at sign-in counts, and so does a refund's code: a code is a code.
3. **The four Finance pages** (`/finance`, `/transactions`, `/refunds`, `/payouts`) read nothing while locked. They show one small card in the canvas (**Enter your code**, "Finance opens for 15 minutes.", the code, a red **Open Finance**). A good code (`unlockFinance`, `challengeAndVerify`) refreshes the page and opens every Finance page for the window.
4. **Every Finance action** checks the same window first and answers "Finance needs your authenticator code again. Reload the page." The refund actions verify their own code before that check, so they always pass it.
5. **Reports is not part of it.** It is a managers' page (`reports.view`, ADR-078), outside `finance.manage`. *(Amended 2026-12-26, owner: "when the finance module is locked, its reports remain unlocked. fix it now". **Reports locks with Finance.** The rules:*
   - *Anyone holding `reports.view` sees the same card in place of Reports (**Enter your code**, "Reports open for 15 minutes.", **Open Reports**), and no figure is read until a code is entered.*
   - *Its managers cannot use `unlockFinance`, which needs `admin.platform`. So `unlockReports` (`lib/admin/reports-actions.ts`) takes the code for anyone who can open Admin. Both actions verify it the same way on the caller's own session (`verifyAuthenticatorCode` in `finance-lock-server.ts`), so a code opens nothing the session could not already open, and one code opens both pages for the window.*
   - *Staff without `reports.view` are still told that Reports is for managers, not asked for a code.*
   - *The Dashboard's sales figures are not covered by this amendment.)*

**Alternatives.** A separate Finance cookie set by the card: rejected, it would be a second credential to protect, and the token's `amr` already says when a code was entered. A database setting checked by `private.require_finance()`: possible later, but the owner asked for the environment, and the database cannot read Vercel's variables. Counting only codes typed on the card: rejected, it would ask again straight after sign-in.

**Consequences.** The window is enforced by the app, not by the database: the database still requires `finance.manage` with two-step sign-in for every row (R-129). Changing the value needs a redeploy on Vercel, or a restart of the dev server, because the environment is read when the server starts. The e2e suite runs without it.

**Tests.** Vitest `finance-lock.test.ts` (3): the variable, the newest `totp` entry, the window. Checked by hand in the browser with a 1-minute window: open after sign-in, locked a minute later, a wrong code refused, a good code opens Transactions, Refunds and the Overview. *(2026-12-26, Reports: Vitest `reports-lock.test.ts` (5):*
- *locked, nothing is read and the card is shown;*
- *open, the report loads;*
- *without `reports.view`, no card;*
- *`unlockReports` needs only an Admin workspace and checks the code on the caller's session;*
- *a refused code is passed on.*

*In the browser, with a 1-minute window, as the Kitchen manager: open after sign-in, locked a minute later, a wrong code refused, a good code opens Reports, and Finance stays closed to the manager.)*

## ADR-122 — The checkout and order pages have the marketplace's header

**Status: Accepted (owner, 2026-12-24: "i think the checkout screen has a different top bar and needs to be fixed").** Amends the order frame of ADR-057 and ADR-083 (a slim bar with the brand, the account and the cart).

**Context.** The landing page, the Store and the Kitchen share one header (ADR-104, ADR-105). The checkout, order, pay and tracking pages had their own slim white bar, so going to Checkout changed the top of the page.

**Decision.**
1. `OrderShell` shows `MarketHeader` (with `away`, so its #links lead to the landing page) in place of its own bar, inside a `LocationMapProvider` for the pickup address. The grey canvas, and the absence of a footer and of a division sidebar, stay.
2. Signing in from the header's account menu comes back to the page it was opened on (`next`, `/checkout` on the checkout).
3. Sticky cards on these pages stop under the header at every height it has (`--page-top` from `--header-edge`).

**Alternatives.** Keeping a slim bar to cut distraction at checkout (the usual shop practice): the owner chose one header everywhere.

**Consequences.** The header's search, Browse and links are on the checkout, so a customer can leave it from there; the cart is kept in the cookie, so nothing is lost.

**Tests.** The checkout, joint checkout and accessibility specs run on the new frame.

## ADR-125 — The Admin Dashboard: today at a glance, each figure from the page it opens

**Status: Accepted (owner request, 2026-12-24: "build the dashboard before commiting. take your time and design a timeless dashboard for the project").** Builds the Dashboard that ADR-050 §3 promised. Its access rule is unchanged.

**Context.** Since ADR-050 the Admin home was a placeholder: a "Dashboard · Soon" link in the sidebar and a list of the person's workspaces. The figures a manager looks for first existed on many pages (Reports, Orders, Stock, Devices, Maintenance, Finance), each behind its own permission, and nothing gathered them.

**Decision.**
1. **One page at `/`, for everyone who opens Admin, scoped as ADR-050 said.** Each part is read through the same database function as the page it opens (`api.sales_report_together` and `api.sales_hours_together`, `api.division_orders`, `api.outlet_settings`, `api.payments_attention`, `api.stock_levels`, `api.list_devices`, `api.maintenance_list`, `api.finance_overview`), with the person's own session. A part the database refuses is left out; the rest still shows. No migration and no new database function. Someone whose access shows none of it gets the list of what they may open.
2. **From the top, in as few words as possible** (owner, 2026-12-24: "the dashboard looks soo bombarded with text. keep it clean by stripping away unimportant texts"):
   - the greeting with the first name and the shop's date; on the right, **the shops now**: a chip per division the person sees (`orders.view` or `settings.view`) with a dot (green open, amber paused or till only, grey closed) and the name, plus one word only when the shop is not simply open ("Closed", "Paused", "Till only"). The times ("Open until 9:00 PM", "Opens tomorrow 11:00 AM", "Online orders paused until …") are in the chip's tooltip and read to screen readers. Open and closed follow the database's `open_now`; the times come from the opening hours, a special day first;
   - **four figures**, each opening its page, with no line under them but a bare "↑ 12%" or "↓ 4%": **Sales today** (`reports.view`: Reports' net sales for today, against the same day last week up to the same time), **Orders today** (`orders.view`: placed today, a mixed order once, cancelled ones left out), **This week** (Monday to today) and **This month** (the 1st to today), both Reports' net sales against the same days last time: the whole days before today's match, then the matching day up to this moment, so a morning is not set against a whole day (on the 31st after a 30-day month, last month whole). The owner kept the first two and asked for two that are not about orders (2026-12-24); In progress and Ready for pickup were dropped, as Coming up and Needs attention already show them. Staff without `reports.view` see Orders today alone;
   - **Last 14 days** (Reports' chart) beside **Needs attention**;
   - **Coming up** (five open parts next due: the time, red when late, the number, the name and the status) beside **Best sellers** (the five products sold most in the 14 days, their sizes added together, with how many). No item lists, no division words (the number's -K or -S says it), no money in Best sellers, and no "Reports" or "All orders" links: the cards above open those pages.
3. **Needs attention lists only what has something in it**, the most pressing first, each row opening the page that deals with it: new orders to accept, orders past their time, payments to look at and a stopped card-payments job (ADR-074), refunds to see to (ADR-114), orders not marked collected (ADR-103), sold out and running low (Stock's words), devices offline (Devices' 90-second rule), service overdue, due soon and in repair (Maintenance). Empty, it says **All clear**.
4. **Finance only when Finance itself would open.** The refunds row needs `admin.platform` and is read only when `financeLock` (ADR-121) says Finance is open; while a code is due it is left out, so the Dashboard never shows Finance figures around the code.
5. **It stays current without saying so**: a realtime signal on the outlets' topics refreshes it (ADR-038), and it also refreshes every 60 seconds (the Orders page keeps 15). The Orders page's Live mark is read to screen readers only.
6. **Links land where they say.** The Orders page opens the tab the address names (`?tab=new`, `active`, `ready`, `unknown`). The sidebar's Dashboard loses "Soon", and the brand mark leads to it (`adminHome` returns `/` for anyone with an Admin workspace). The top bar's product search, which showed on the Dashboard only, is gone (owner, 2026-12-24); Products keeps its own.
7. **Design: calm and fixed.** The Admin canvas with white cards in Finance Overview's measures; only titles bold; one colour per meaning (red: act now, amber: look soon, blue: for information, green: open or good); no red button, because the page only opens other pages. On a narrow screen one column, with Needs attention above the chart. Everyone sees the same layout, less what they may not see.

**Alternatives.**
- **One database function returning every figure.** Rejected for now: it would be a second definition of each figure that could drift from its page. Reconsider if the page grows slow (R-136).
- **Widgets each person arranges.** Rejected: a dashboard people learn by heart works because it does not move.
- **Today by the hour.** Reports already shows it when today's bar is opened (ADR-120); two weeks shows the trend.

**Consequences.**
- About a dozen reads per visit, repeated each minute while it is open (R-136).
- The order figures come from `api.division_orders` with the Orders page's 200-row cap, so on a very busy day they undercount exactly as that page does (R-135).
- `admin-nav.test.ts` now expects the brand mark to open the Dashboard.

**Tests.** Vitest `dashboard.test.ts` (19: the shop's clock, greeting, last week so far, the change, the week from Monday, this week and this month against the same days last time (a Monday, the 1st, the 31st after February), the shops' words with special days, the order counts, due times, Coming up, best sellers, stock words, Needs attention's order); `admin-nav.test.ts` updated (14). e2e `admin-dashboard` (5, passed 2026-12-24): its own admin `e2e-dashboard` enrols two-step sign-in, so no seeded authenticator is touched; no search in the top bar; Sales today, This week and This month each equal Reports' net sales for the same days and open it; Kitchen staff see only the Kitchen and no money; nothing is wider than the window at 1440 and 390px. axe: no violations for the admin at 1440 and 390px, nor for Kitchen staff. `auth.spec.ts` is updated for the new page but was not run, because it resets `kmanager`'s authenticator.

## ADR-126 — Products, Stock, Customers and Orders export; a supplier never used can be deleted

**Status: Accepted (owner, 2026-12-24: "i think i do not have export options for some important data like products. also, if i add a supplier, can i delete them?"; answers: export "Products and Stock, Customers and Orders"; suppliers "Delete if never used").** Amends ADR-110 §5 and ADR-108 §7 (suppliers were never deleted).

**Context.** Only Transactions, Reports and Assets had **Export** (ADR-117). Products had Import but no way back out, and the other lists people keep in spreadsheets (stock counts, customers, the day's orders) had none. A supplier added by mistake (a typo, a duplicate) could only be switched off and stayed in the list for good, because a trigger refuses every delete on `suppliers`.

**Decision.**
1. **The same `ExportButton` on four more lists**, in the header beside the page's other buttons. On a phone it shows the sheet alone (still read as "Export as CSV"), so the header's red action keeps its line. Files are UTF-8 CSV with a BOM, CRLF lines and a formula guard (`toCsv`), named by the shop's date. *(Later the same day, owner's choice of six designs: Import and Export are one pair, a white button with the green sheet on its own square, arrow up for Import and down for Export; Import stands first.)*
   - **Products** (`exportProducts`, `catalogue.view`): *(changed 2026-12-26, owner request: only the ticked products, from Export in the selection bar; the header button is gone, and view-only staff can tick rows to export)* one line per size with that division's price (ADR-005), all statuses, the table's filters aside. The columns start as the Import template's (Name, Brand, Pack, Price, Barcode, SKU, Category, Tax, Description), so a Store sheet reads back through Import; Division, Status, Sold by, Online, Till and SNAP follow. Stock is per outlet, so it is on Stock's file.
   - **Stock**: the lines the list shows (division, search and level filter), every page, made in the browser from what the page already holds: quantity as a number with its unit, status, low at, at zero, barcode, SKU and the day of the last change.
   - **Customers** (`exportCustomers`): what the search and filters find, every page, at most 10,000. **Only a manager (`customers.manage`)**: names, emails and phone numbers leave the system in it; staff who only view customers do not see the button and the action refuses them.
   - **Orders**: the orders the list shows (its day, search and filters), every page, made in the browser. A longer stretch is Reports → Export. The Orders header moved into the board so Export sits beside Live.
2. **A supplier nothing names can be deleted** (`api.delete_supplier`, 0131): from **Edit** on its page, **Delete** swaps the panel to a confirmation (no dialog over it). The database refuses a supplier any delivery, purchase order, stock change, asset, maintenance plan or service record names (`MAKOLA_IN_USE`), and the panel says to switch off **In use** instead. The same permission as saving one (`assets.edit` or `inventory.receive`). The row is locked first, so nothing can name it meanwhile; the deletion is audited (`supplier.deleted`, with the row as it was). The no-delete trigger stays: it now lets through only the one row the function has checked and named in a transaction-local setting.
3. **Every export is in the audit log** (owner, 2026-12-24: "add the audit log entry for exports"; `api.note_export`, 0132), all seven: Products, Stock, Customers, Orders, Assets, Transactions and Reports. Before a file is handed over the app writes `export.<list>` with who, how many rows and the filters as the page shows them (a few plain values). The server-built files (Products, Customers, Assets, Transactions) write it in the same action; for those the browser makes from the page (Stock, Orders, Reports) the button first calls `recordExport`, and makes the file only after. The database refuses a list the caller cannot read (the permission its page needs: `catalogue.view`, `inventory.view`, `customers.manage`, `orders.view`, `assets.view`, `finance.manage`, `reports.view`). If the entry cannot be written, no file is made. The Audit log has an **Exports** area and shows the filters in words ("Search: ama · Type: guest").

4. **Only ticked rows are exported (owner, 2026-12-26: "even if no items are selected, it exports everything. it should not work that way"; then "add row ticking to the other lists").** Products, Orders, Customers, Stock, Transactions and Assets have a tick box on each row; Export is in the selection bar that ticking opens, and the header buttons are gone. This replaces "what the list shows, every page" in 1. Changing a filter clears the ticks (on Products, rows out of sight do not count); turning pages keeps them. The server-built files take the ticked ids and read the list again under the caller's own permissions; the audit entry counts the ticked rows. Phones show no tick boxes, so they do not export. Reports has no rows to pick and keeps its button.

**Alternatives.** Exporting Products as the table filters it: the filters live in the table, and a whole catalogue is what a spreadsheet wants. Customers for everyone who sees them: rejected, a list on screen is not a file that leaves. Deleting any supplier and clearing its links: rejected, history would lose its names. A soft-delete flag: In use already hides one.

**Consequences.** Every export adds one audit entry; a file built in the browser can be copied off the screen without one, as the page itself can. The CSV is built on the server for Products and Customers and in the browser for Stock and Orders, from rows the person can already read.

**Tests.** pgTAP `67_delete_unused_supplier` (13); `54_suppliers` still finds a plain delete refused; `68_export_audit` (11: who may note which list, unknown lists, counts and filters refused, what is kept). Vitest `exports.test.ts` (6: the four files, a product sheet read back through Import, the formula guard); `audit.test.ts` (labels, the Exports area, filters in words). e2e `admin-customers` and `admin-stock` find their export's audit entry; the Assets, Transactions and Reports exports pass with the entry written. e2e: `admin-products`, `admin-stock`, `admin-customers` (staff see no Export), `admin-orders` each download and read their file; `admin-suppliers` deletes one added by mistake and is refused for one with deliveries. Passed 2026-12-24.

## ADR-127 — The Products bulk bar changes every status in one call and shows it at once

**Status: Accepted (owner, 2026-12-24: "when i change a product status via the bulk selection, why does it take a while?" … "yes, fix it").**

**Context.** The bulk bar called `api.save_offering` once per selected product, one after the other, then the page was built twice: once in the action's answer and again by a `router.refresh()`. Until both came back the rows kept their old status, while the bar had already gone, so nothing seemed to happen.

**Decision.**
1. **One call**: `api.set_offerings_status` (0133) runs the same `api.save_offering` for each id (at most 200, each once) in one transaction, so every check and audit entry is unchanged, and either all the products change or none does. A refusal keeps its code and names the product in the error's detail; the bar's message starts with it ("Goat Meat: …").
2. **Shown at once**: the selected rows show the new status on the click, as the row's own Status select already did, with the server's status at the click as each one's base, so the refreshed list clears it; if the call is refused, every row goes back and the message shows. Archiving is not shown ahead (the select has no Archived); those rows wait.
3. **One page build**: the action's `refreshDivisions()` sends the refreshed page in its answer; the bar no longer asks for a second one.

**Alternatives.** Running the saves in parallel: still one round trip each, and a half-done change on a refusal. A new set-based update: it would restate `save_offering`'s checks.

**Consequences.** A bulk change that one product refuses now changes nothing (before, the ones before it stayed changed). Timed on the dev server: five products show their new status 72ms after the click and are saved 190ms after it.

**Tests.** pgTAP `69_bulk_offering_status` (11: who may, two products in one call, the same id once, one refusal refuses all, unknown status, no ids, bad ids, other keys, each product audited, the product named in the detail). e2e `admin-products-bulk` (the shown status with a row changed by hand) and `admin` pass.

## ADR-128 — Asset labels on Avery sheets, and room checks with the phone's camera

**Status: Accepted (owner, 2026-12-24: "start facilities A3 labels and room checks"; chose Avery sheets, the asset's name and the business on each label, and a WebAssembly reader for iPhone).** Builds stage A3 of ADR-108. Migration 0136 (written as 0134 and renamed because 0135 was applied first; 0134 stays unused, and the 0104 that ADR-108 reserved went to other work); pgTAP 66.

**Context.** The register (ADR-108) knows where each asset should be, but checking a room against it meant reading tags by hand. ADR-108 planned QR labels and room checks.

**Decision.**
1. **Labels.** A side panel prints labels for one asset (Print label in the asset's ⋮ menu) or for the register as filtered (Labels in the Assets header; up to 600). (Until 2026-12-27 this was a page, `/assets/labels`; the owner asked for a panel instead.) Sheets: Avery 5160 (30 a sheet, 2⅝ × 1 in) and Avery 5163 (10 a sheet, 4 × 2 in), laid out in inches for printing at 100%. Start at label uses a sheet already begun; One per piece gives each piece of a group its own label. A label holds a QR code (error correction M, one SVG path drawn with `uqr`), the name, the tag and "Makola · <location>": no price, serial number or person. Retired assets get none. Label rolls (ADR-108 item 11) are not built, because the owner chose sheets.
2. **A label's link** is the Admin origin from `getAppOrigin` plus `/a/<tag>` (`/a/A-0042`). Any phone camera opens it; `/a/[tag]` finds the asset with `api.find_asset` and opens its page for someone signed in who may see it. Anyone else gets the sign-in page or Not found. The register's search already accepted a scanned link (ADR-108).
3. **A room check** (Facilities → Room checks, `/assets/checks`) checks one place. Starting one snapshots the place's assets that are not retired, each expected at its quantity. If the place already has an open check, the person joins it: there is one open check per place (a unique index). A switched-off place cannot start one. Anyone with `assets.check` at the location may scan; `assets.view` may look.
4. **Each scan counts one piece.** A scanned label or a typed tag adds one piece to its line. A group of ten chairs sharing one label is either scanned ten times or counted with the stepper (All here). A single asset can be ticked by hand.
   - The label of an asset the register lists elsewhere counts as extra ("belongs in Walk-in").
   - A label no asset has, or a retired asset's, is kept as unknown.
   - An asset at another location that the person cannot see is also treated as unknown, so a scan reveals nothing about it.
5. **A scan counts once.** The browser makes a key for each scan and resends it unchanged after a lost connection. `api.scan_asset_check` returns the first answer for a key it has already seen, even after the check has ended. The camera counts a label when it comes into view, and again only after it has been out of view for 1.5 s.
6. **Moving in.** From the check, something extra can be moved into the place (`api.move_into_asset_check`, `assets.move`). It calls `api.move_asset` with the check's id, the pieces found (a group found only in part splits) and the note "Found in the room check of <place>".
7. **Finish or give up.** A finished check lists what is missing (not every piece found) and what is extra. Each asset's history then shows seen, missing or elsewhere (`api.asset_history`, since 0097). A check given up counts nowhere. Starting, finishing and giving up are audited (`asset.check_started`, `asset.check_finished`, `asset.check_given_up`).
8. **The camera.** The back camera is read a few times a second. The reader is the browser's own `BarcodeDetector` where it reads QR codes, otherwise `zxing-wasm` 3.1.9 (MIT, ZXing built for WebAssembly), loaded only when the camera starts. Its `.wasm` file is served from `/media/vendor/zxing-wasm/<version>/`, never from a CDN: `pnpm vendor:zxing` copies it, and a unit test checks its sha256. Admin's Permissions-Policy already allowed the camera (ADR-112).
9. **CSP.** WebAssembly needs `'wasm-unsafe-eval'` in `script-src`. It is added on staff hosts for the room-check page (`/assets/checks/<id>`) only. It lets the page compile WebAssembly, not run JavaScript `eval`. A policy stays with the page first loaded, so every link that opens a check loads the page in full.

**Alternatives.**
- Label rolls on a label printer: the shop has no such printer.
- A label with only the tag: a phone camera could not open it.
- The reader from a CDN: one more origin in the CSP, and a file that could change under us.
- WebAssembly allowed on all of Admin: wider than needed.
- One scan counting a whole group: a check could not tell 3 chairs from 10.

**Consequences.** Labels line up only when printed at 100% (actual size), which the page says. On iPhone the reader is the WebAssembly one (about 1 MB, loaded once). A check open on two phones refreshes every 4 seconds. A place or asset that a room check has listed can no longer be deleted (ADR-129).

**Tests.**
- pgTAP `66_room_checks` (46): who may start, join, scan and end a check; the snapshot leaves out retired assets; a second start joins the open check; a scan sent twice counts once and still answers after the end; unknown labels, retired assets and another location's assets; counting a group; moving in, with a split; history after finishing; giving up.
- Vitest `asset-checks.test.ts` and `asset-check-reader.test.ts`: what a scan says, which camera frames count, the label layout on both sheets, scan keys, and the vendored file's hash. `csp.test.ts`: WebAssembly only on a room check, and only on staff hosts.
- e2e `room-checks`: the labels page and its print copy; a label's link; a check that counts typed labels, says what belongs elsewhere and moves it in; the fake camera reading a printed label once with the WebAssembly reader; a finished check with what is missing. `assets` passes too. Passed 2026-12-24.
- Not tested here: an iPhone (R-137).

## ADR-129 — Assets, places, asset categories, plans, catalogue categories and option groups made by mistake can be deleted

**Status: Accepted (owner, 2026-12-24: "now i can delete suppliers safely. what about devices, assets and other items? especially when mistakenlly created?"; chose all four: assets; places and asset categories; maintenance plans; catalogue categories and option groups).**

**Context.** ADR-126 let a supplier nobody used be deleted. The other things people add by hand could only be switched off, archived or retired, so one added by mistake (a typo, a duplicate) stayed in every list and filter for good. Devices already had Delete while never paired (ADR-059); a paired one is revoked.

**Decision.**
1. **Delete while nothing uses it.** Each has a security-definer function (0135) that deletes it only while nothing points at it, and otherwise refuses with `MAKOLA_IN_USE` and a sentence saying what uses it and what to do instead:
   - `api.delete_asset({id, version})` (`assets.retire`): not retired, never split, never moved, no service records, papers or photos, never listed by a room check (rule from the room-checks work, ADR-128). Its plans go with it. Audited `asset.deleted`.
   - `api.delete_maintenance_plan({id})` (`assets.edit`): no service logged under it. Audited `asset.plan_deleted`.
   - `api.delete_place({id})` (`assets.edit` at its location): no asset in it now or ever (moves), and no room check done there. Audited `place.deleted`.
   - `api.delete_asset_category({id})` (an assets editor somewhere): no asset, retired ones too. Audited `asset_category.deleted`.
   - `api.delete_category(id)` (`catalogue.archive`): no products, archived ones too, no categories under it, no promotion naming it. Audited `catalogue.category_deleted`.
   - `api.delete_modifier_group(id)` (`catalogue.archive`): no product offers it and no order chose it or its options; its options go with it. Audited `catalogue.option_group_deleted`.
2. **The no-delete triggers stay.** A plain `delete` is still refused. `private.reject_unchecked_delete(kind, id column)` lets through only the row the function names in the transaction-local `makola.delete_checked` (`asset:<id>`, and so on), as `makola.delete_supplier` does for suppliers. `asset_moves` stays append-only; only an asset's first move (its "added" row) goes with it.
3. **In Admin**, each is a second step in what is already open, never a dialog over a panel: the place, asset category and plan panels have a red-text **Delete** that swaps the panel to a short note and **Delete place / category / plan**; the asset's ⋮ menu has **Delete…** (not for retired ones) with its own panel, after which the list opens with "The asset was deleted."; the Categories and Options & extras ⋮ menus have **Delete…** beside Archive…, confirmed like it. A refusal shows the database's sentence in the panel or the pop-up.

**Alternatives.** Deleting with everything that hangs on it: history and orders would lose their names. A hidden flag: switched off, archived and retired already hide. Deleting a moved or serviced asset after a second confirmation: the audit trail of money and repairs is why the register exists.

**Consequences.** Only what was never used can go, so a mistake noticed late is switched off, archived or retired as before.

**Tests.** pgTAP `70_delete_unused_items` (28: each kind deleted while unused; kept when moved or serviced (asset), with services (plan), holding or once holding assets (place), used by assets (asset category), with products (category), on a product (option group); staff refused; an old version refused; plans, options and the added row go with their owner; each deletion audited; a plain delete of an asset, a move or a place still refused, and the way through passes only the row it names). The other refusals (papers, splits, room checks, promotions, child categories, order choices) are in the functions and not yet covered by a test. e2e `admin-assets` deletes a place, an asset category, a plan and an asset added by mistake and is refused for the place and the asset in use; `admin` (`admin-products`) deletes an option group and a category and is refused for Sides, which has products. Passed 2026-12-24.

## ADR-130 — Guest orders go only through the server, with limits per address and per location

**Status: Accepted (owner, 2026-12-24: "fix the guest order issue from the report", Finding 1 of `docs/security/PENTEST_REPORT.md`; closes R-66).**

**Context.** Guests placed orders with the publishable key: `api.place_order` was granted to `anon`, so a script could skip the checkout's Turnstile check. The only limit was 0051's eight online orders an hour per customer, email or phone, and a script that changes them each time passes it. Every order prints tickets, holds stock and takes one of the location's daily order numbers (about 44,000, `private.daily_number`), so a script could also use them up and stop all ordering, the till included, until the next day.

**Decision.**
1. **`anon` can no longer call `api.place_order`** (0137). Signed-in customers and staff still call it with their own session and its limits (0051).
2. **Guests go through `api.place_guest_order(p, p_client_hash)`**, granted to `service_role` only. The checkout calls it through `placeGuestOrder` in `packages/database/src/admin.ts`, after Turnstile passes, with `clientIpHash()` (null when the host gives no address). It refuses a signed-in caller and anything but an online order, then runs `api.place_order` unchanged, so every price, availability and contact check stays where it was.
3. **Two limits no change of contact details gets around**, in `private.order_limits`: 10 guest orders an hour from one address (`guest_per_address_per_hour`) and 40 guest orders in 10 minutes at one location (`guest_per_location_per_10_minutes`, a ceiling even for many addresses; at most 5,760 a day, far under the numbering limit). Signed-in customers and the till are not counted. Each guest order is noted in `private.guest_orders` (order, location, address hash; kept two days). The limits are counted after the order is placed, in the same transaction, so a refused order rolls back with everything it made; a retried request (same idempotency key) returns the same order and is counted once.
4. **The checkout explains a refusal**: "Guest checkout is very busy right now…" for the location ceiling, and the existing "several orders in the last hour" message for an address.

**Alternatives.** Turnstile in the database: it cannot call Cloudflare. A per-address limit without moving the call: every guest reached the database from the app server's address, so it could not be told apart. Counting before placing the order: the location is known only once the order is resolved, and a count after a rolled-back insert is the same.

**Consequences.**
- The per-address limit is only as good as the address the host reports. `clientIpHash()` reads the first `X-Forwarded-For` value (Finding 2 of the report, still open); where a client can set it, the location ceiling still holds.
- The secret key now places guest orders, so `placeGuestOrder` is one more named operation that must be called only after the checkout's own checks.
- A busy hour of real guests above 40 in 10 minutes at one location would be refused; raise the column if that happens (signed-in customers are unaffected).
- e2e: `resetThrottling()` clears `private.guest_orders`, because every local run orders from one address.

**Tests.** pgTAP `71_guest_orders_server_only` (20: grants; a direct anon order refused; the server places a guest order and notes it; bad address, non-online, non-object and signed-in callers refused; a retry is one order counted once; the per-address limit, its rollback, another address and no address; the location ceiling; a signed-in customer still orders). pgTAP 05, 08, 15, 18, 25, 26, 28, 29 and 36 now place guest orders through the server, and 25's grant lists name the change; the whole suite passes (67 files, 2,529 tests). e2e `kitchen-checkout`, `joint-checkout`, `store-site` and `admin-customers` pass (36). Live: the publishable key gets "permission denied" for both functions. Passed 2026-12-24.

## ADR-131 — Notifications: the Dashboard's Needs attention behind the bell

**Status: Accepted (owner, 2026-12-25: "notification should be done, it still show coming soon. i don't want a dedicated page for that, not even a full side modal").**

**Context.** The top bar's bell (owner request, 2026-12-23) opened a small panel saying "Coming soon". The Dashboard (ADR-125) already works out what needs someone: new orders to accept, orders past their time, orders not marked collected, payments and refunds to see to, the card payments job, sold out and running low, devices offline, and service overdue, due soon or in repair.

**Decision.**
1. **The bell shows the same list**, read by `loadNotifications` in `dashboard-server.ts`, which shares its reads with `loadDashboard` (`attentionParts`), so the bell and the card always agree. Each part is read with the person's own session and left out when the database refuses it; Finance's figures only while Finance is unlocked (ADR-121).
2. **A small drop-down, nothing more**: the popover under the bell, 340px wide, a line per item (tone dot, words, an optional note such as an amount, the count), each opening the page that deals with it and closing the drop-down. "All clear" when nothing is listed; "Nothing to show for your access." when no part could be read. No page, no side panel.
3. **A number on the bell** counts the red and amber lines (9+ above nine). Blue lines (service due soon, in repair) are listed but not counted, so a long repair does not keep the number up for weeks. The button's name carries the number: "Notifications: 3".
4. **Nothing is stored or marked read.** A line goes when its cause is dealt with. No table, no migration.
5. **Kept current** by the server action `readNotifications` (`lib/admin/notification-actions.ts`): on each page change, when the drop-down opens, every minute while the tab is in view, and at once on a data-free signal on the outlets' private topics (ADR-038). It never redirects: a session that ended or is mid sign-in gets an empty list, and the next navigation handles it.

**Alternatives.** A stored feed with read and unread: a table, triggers on every event and a per-person read mark, for a business where every item already has a page that clears it. A page or a side panel: refused by the owner.

**Consequences.** Every open Admin tab reads the attention parts once a minute and on each page change; the reads are the Dashboard's, with the same limits. An event that clears itself before the next read (an order accepted within the minute) never shows, by design. Staff with no Admin page see no bell (the bell is Admin's only).

**Tests.** e2e `admin-dashboard` "the bell lists what Needs attention lists…" (the same links in the same order, a drop-down no wider than 360px, a line opens its page and closes it); `store-admin` checks the bell no longer says "Coming soon".

## ADR-132 — The Dashboard's order figures are counted in the database

**Status: Accepted (owner, 2026-12-25: "check why orders past their time shows 142", then "yes, do both").**

**Context.** The Dashboard (ADR-125) and the bell (ADR-131) counted Orders today, New orders to accept, Orders past their time and Not marked collected from `api.division_orders`, which returns at most 200 parts, open ones first and newest first. The local database had 385 open parts left by end-to-end runs, so the figures were cut: 45 new against 108 waiting, 142 late against about 300, and 19 orders today against 58. A real shop rarely has 200 open parts, but the figures would then be wrong without a sign.

**Decision.**
1. **`api.division_order_counts({since})`** (0138) counts the same parts `division_orders` would return, with the same outlet scope (`orders.view`) and the same rule for orders paid online (ADR-074), and no row limit. It returns today, online, counter, fresh, in progress, ready, unknown and late, by the rules the TypeScript `orderFigures` used, which it replaces (`toOrderFigures` reads its answer).
2. **The list stays for what lists**: Coming up still reads `division_orders`; the bell no longer reads the list at all.
3. **Open parts from earlier days stay counted.** An order nobody finished yesterday still needs someone; the Orders page lists it too.
4. **The stale test orders were cancelled in the local database only** (2026-12-25): 356 parts placed before that day, through `api.transition_fulfillment` as the seeded admin, so stock came back (34 movements) and nothing was deleted; no refunds were due.

**Alternatives.** Raising the list's limit: moves the cliff, and the list is sent whole to the browser. Counting in TypeScript from an unlimited list: every Admin tab would fetch every open part each minute for four numbers.

**Consequences.** One more read per Dashboard load and per bell check, a single aggregate over the open parts and today's. A location manager without `orders.view` sees no order figures, as before (the list had the same rule). End-to-end specs that place orders now cancel the ones they leave open when they end (`cancelOpenOrders` in `e2e/order-helpers.ts`, added 2026-12-25 at the owner's "yes, make the specs cancel their orders"): through the same transition as staff, as the seeded admin with a session that lives only inside that transaction, so stock comes back; a part paid online by card is left alone, since cancelling it would queue a refund. The till, KDS, Store display, order-parts and both checkout specs do this. The Orders page itself still lists at most 200 parts (open first), so past that its tabs would miss the oldest open ones; the Dashboard's figures would then be higher than what the page shows.

**Tests.** pgTAP `72_division_order_counts` (22: each figure; a mixed order once; late by pickup time and by prep time; cancelled, finished and unconfirmed online orders left out; Kitchen staff see the Kitchen's parts only; someone without `orders.view` counts nothing; `since`; 213 waiting counted while `division_orders` stops at 200; grants; and `api.asset_check` now volatile (0139)). Vitest `dashboard` reads the answer, anything missing or wrong as 0.

## ADR-133 — Phase L starts now, with a simpler sync: one owner per row, an outbox up and a change log down

**Status: Accepted (owner, 2026-12-25: "you should begin phase L, i will leave everything to you to handle, make the best decision, not any complicated work. make your design less complex but sophisticated, don't introduce unecessary stuffs").** Amends ADR-044 (timing: Phase L starts before K1, not after) and simplifies ADR-045 and ADR-046 as below. **ADR-039 stays in force and no offline operation is claimed** until the hardware checks (L1) and the pilot at the shop (L6) pass.

**Context.** ADR-044 to ADR-046 approved a Local Operations Server (LOS) at each location, with a sync agent, allocations of stock to the cloud, requests from non-owners, a warm standby and pgBackRest. The owner asked for the same result with less machinery. The ownership guards, the outbox tables and the origin-partitioned order numbers were already in place (0046, M-L2).

**Decision.**
1. **One owner per row, nothing else.** `owner_site_id` null means the cloud owns the row; otherwise that site does. `private.deployment` says which side a database is. The guard triggers of 0046 refuse a write by anyone else. There are no requests from a non-owner (ADR-045's request queue is not built): what a site cannot change, it does in the online Admin.
2. **Up (site → cloud): the outbox.** A row trigger (`sync.capture_up`) on every site-owned table writes `sync.outbox` in the same transaction, numbered by a sequence. The agent uploads committed events in that order (a parent always commits before a child can point at it) to `api.sync_ingest`, at most 200 a call. The cloud applies each in a savepoint: *applied*, *duplicate* (applied before), *deferred* (a foreign key not there yet: the batch stops and is sent again) or *rejected* (written to `sync.failures`, never dropped; sent again with `api.site_retry_uploads`). Each payload carries its SHA-256; the agent passes the site's JSON through untouched, so the hash matches (0145 also lets a rejected event be judged again).
3. **Down (cloud → site): one change log per site.** A row trigger (`sync.capture_down`) logs every cloud row a site needs into `sync.change_log`. Positions are given out only when the site pulls (`sync.position`, under a lock, in sequence order), so a transaction that commits late is never skipped. The site applies entries as the database owner with `session_replication_role = replica` (no triggers, nothing echoed back), then runs the few side effects it needs (`sync.after_apply`: stock levels, display signals, payment status).
4. **First sync is a seed, not a snapshot API.** `sync.seed_site` writes every row the site needs into its change log; the agent's `init` empties a fresh database (keeping reference rows the migrations made, 0144), pulls everything, copies the staff accounts and makes the database the site (`sync.become_site`, which also counts stock from the ledger). A resync is a re-seed.
5. **Online orders are handed over whole, at commit.** When an online order at a location whose site is `active` is placed or released, a deferred trigger moves the whole order to the site: header, parts, lines, options, events, savings, non-card payments, stock movements. Card payments stay the cloud's and are sent down read-only.
6. **The cloud protects a site's location.** Till orders there are refused ("runs on its own server"). Online orders there are paused (`OUTLET_CLOSED`) when the site has not been in touch for 2 minutes, so a shop that lost its connection gets no orders it cannot see.
7. **Stock without allocations.** A site counts its stock from the movement ledger, which holds its own movements and the cloud's movements at its stock rooms (read-only, 0143). The cloud's levels are counted from the same movements. Oversells that slip through (an online order in the 2 minutes before the pause) are flagged for review. ADR-046's allocations are not built.
8. **Customers:** a site's till may create one; the cloud adopts it (owner → cloud) and sends it back down. Sign-in links (`auth_user_id`) never go down.
9. **Staff accounts** (auth users, identities, MFA factors, profiles of the location's staff; since ADR-137 active staff only, no platform admins, no tokens) are copied whole whenever their hash changes, so staff sign in at the shop with the same username, password and authenticator (Q-29: MFA secrets are replicated; the database is on the site's encrypted disk).
10. **The site server is a device** (`site_server`, ADR-027): publishable key plus its own device token, `api.sync_*` only, its own location only. It never holds the cloud's secret key. It pairs once with a code from the online Admin (Devices → **Shop server**, `api.create_site`), where the manager also sees contact, lag and problems and switches it live or stops it.
11. **Polling, not wake-ups.** The agent runs a round every 5 seconds (upload, pull, staff), backing off from 2 seconds to 5 minutes with jitter when the cloud cannot be reached. A refusal (revoked, suspended) waits 5 minutes.
12. **Operations kept small:** no warm standby (a spare unit and a restore, or a resync from the cloud, which holds everything the site has uploaded); an hourly encrypted `pg_dump` instead of pgBackRest; no mutual TLS (HTTPS plus the device token).
13. **Going live is a status.** `api.set_site_status` moves a site from `provisioning` to `active` only while its server is in touch, and hands over the location's open online orders; it cannot leave `active` while the site still holds open orders.
14. **Site mode of the web app** (`MAKOLA_DEPLOYMENT=site`): the same build serves only `admin.` and `pos.` on the site's own root domain (customer hosts get the holding page; `MAKOLA_LIVE_APPS` may not name a customer app), against the site's own Supabase (a hosted project is refused at start-up). A sync light stands in the Admin and till top bars (Synced, Catching up, Sync needs a look, No internet), and on the server Admin → Devices shows its own sync with "Send again" (`api.site_retry_uploads`). A `NOT_OWNER` refusal says where the change is made (`notOwnerMessage`).
15. **A site works only for its own location** (0146): it holds every location as reference data, but a person's grants narrow to the site's location there, and it takes no order for another location.

**Alternatives.** ADR-045 as written (requests, per-aggregate versions checked on ingest, realtime wake-ups): more parts, no gain at one or two shops. Logical replication: no business rules on the way in, and WAL kept for every outage.

**Consequences and open limits.**
- The online Admin cannot change an order a site holds (`NOT_OWNER`), and a customer cannot cancel such an order from the tracking page; staff at the shop do it.
- "Pause online ordering" at the shop writes a cloud row and is refused there until a site → cloud request exists; it is done in the online Admin.
- KDS screens paired in the cloud are paired again at the site.
- Cloud and site must run the same migrations; the agent reports its version, and an update is rolled out to the cloud first.
- Not built yet: the 72-hour credential limit (Q-29), stale-price and revoked-permission flags (ADR-045), and the site → cloud request queue.
- `sync.guard_triggers()` must run at the end of every migration that adds a trigger to a synced table, so applying cloud rows never fires side effects twice.

**Built in:** migrations 0140–0146 (0143 to 0146 are fixes the end-to-end run found: the deployment row and stock on first sync, reference rows kept, a rejected event judged again, the site's own location), `apps/sync`, `infra/site`, `scripts/site-dev.mjs` (a second local stack: `start`, `test`, `register`, `unregister`, `web`) and `scripts/site-dev-soak.mjs`.

**Tests.** pgTAP `73_sync_engine` (49: guards, seed, pull, ingest, a rejected event sent again, the cloud's movements down, handover, the 2-minute pause, the site's own location, the site's half, retry); 22 and 25 updated; the whole suite passes (69 files, 2,600 tests). Vitest `apps/sync` (12, the raw upload included), `config` (site deployment), `domain` (`notOwnerMessage`). e2e `admin-devices` (3: the Shop server section shown only with `devices.manage`). Spike L1 (software): every migration and the whole pgTAP suite pass on a second Supabase stack (68 files, 2,551 tests). End to end on two local stacks (2026-12-25): catalogue, staff accounts and stock arrive; an online order is handed over and accepted at the site; till orders upload; stock matches the ledger on both sides; after 2 minutes without contact the cloud pauses online orders, and the orders taken just before reach the site when it is back. Soak G-11 (`site-dev-soak.mjs`): 300 till orders with the agent killed 8 times mid-run and 50 events sent twice; site and cloud identical, no failures. Site mode on :3100: a cashier signs in with the copied account and sells from the site's catalogue at the site's own location; the light says No internet or Catching up as it should; a manager sees the site's sync. **Open:** L1 hardware, G-12 on the mini PC, G-13, the pilot (L6).

## ADR-134 — The pay run: the week's supplier invoices in one place, missing invoices, and checks waiting for pickup

**Status: Accepted (owner, 2026-12-25: "the manager usually write checks and keep it for the supplier, they come and pick it up … the manager pays them weekly"; "build the pay run, missing invoices and check pickup").** Builds on ADR-112. A payment is still a record: no money moves.

**Context.** At the shop a cashier takes a delivery in and keeps the paper invoice for the manager, who pays the week's invoices, mostly by check. The check waits at the shop until the supplier collects it. Invoices went missing between the two. Paying meant opening each supplier, and nothing said whether a check that had been written was still in the drawer.

**Decision.**
1. **Admin → Inventory → Pay run** (`/pay-run`), with three tiles: **To pay**, **Invoice missing** and **Checks waiting**. It is open to those who take deliveries in (`inventory.receive`) or pay them (`inventory.pay`). Only those who pay see To pay or any amount.
2. **To pay:** one card per supplier owed, the one waiting longest first. Each card shows its unpaid invoices oldest first (received, number, total, what is left, an *Invoice missing* tag) and one **Pay** button. A row opens the delivery's panel with the scan (ADR-112).
3. **One payment for several invoices** (`api.pay_suppliers`). The manager ticks the supplier's invoices (all are ticked to begin with) and types the total of any invoice that has none. The amount defaults to what they leave. The payment is spread oldest first, and each invoice shows its part. Check is the default way, and a check needs its number. The parts share `batch_id`, so the check stays one check.
4. **A check waits for pickup.** Every check payment recorded from now on (`waiting_pickup`, set by a trigger) is listed under Checks waiting: written on, supplier, check number, invoices and amount. Whoever hands it over (cashier or manager) presses **Picked up** and types who took it, or "Mailed" (`api.check_picked_up`, for the whole check). The delivery's panel says *Waiting for pickup* or *Picked up by … on …*. Check payments recorded before this have no pickup state.
5. **Missing invoices.** A delivery that is not taken back and has no scanned page is listed under Invoice missing and tagged on To pay and in its panel. **Add invoice** opens the Receive items scanner. Its pages join any already there (`api.add_delivery_invoice`, up to 10). The Dashboard's Needs attention, and so the bell, counts them (*Invoice missing*, amber). Paying is not blocked: some suppliers never send an invoice.
6. **Audit:** each invoice's part of a payment (`inventory.delivery_paid`, with the batch), each pickup (`inventory.check_picked_up`) and each invoice added (`inventory.delivery_invoice_added`).

**Not included.** Undoing a pickup, voiding a whole check in one step (its parts are removed one by one, as before), due dates and payment terms, credits and returns, and a printed weekly sheet.

**Consequences.** Migration 0147 (with 0148, which only types three empty arrays for `db lint`, and 0149–0150, an index the schema rules ask for) adds four columns to `stock_delivery_payments` (`batch_id`, `waiting_pickup`, `picked_up_at/by/name`) and one trigger (guarded with `sync.guard_triggers()`). It restates `api.delivery` (its outlet, `can_add_invoice`, and each payment's pickup state and invoice count) and `private.can_write_invoice` (those who pay may store an invoice's pages too). The tables stay site-owned (ADR-133), so at a shop with its own server, checks are picked up there.

**Tests.** pgTAP `74_pay_run` (47). Vitest `pay-run.test.ts`, `dashboard.test.ts` and `admin-nav.test.ts`. e2e `admin-pay-run` (4: one check for two invoices oldest first, the pickup, an invoice added later and the Dashboard line, Kitchen staff kept out).

## ADR-135 — One rewards programme for the whole business

**Status: Accepted (owner, 2026-12-26: "a reward should not have separation between kitchen and store. all should just be one").** Amends ADR-079, where each division had its own programme and the Store's stayed off.

**Context.** Each division had its own programme, so points earned at the Kitchen could not be spent at the Store. The Store's Rewards link in Admin read *Soon*. The Kitchen and the Store launch together with one checkout (2026-12-22), and the customer has one account for both (ADR-040).

**Decision.**
1. **One programme.** `reward_programs` holds one row, with no division. It keeps the settings of the programme that was on, or the Kitchen's if both or neither were. Customers earn at the same rate on Kitchen and Store orders, at the till or online. A part of the order earns when it is handed over, on what was paid for it after savings.
2. **One balance per customer.** Points from both divisions add up. The balance resets 12 months after the last order that earned or spent points, anywhere. The ledger still records where points were earned (`reward_ledger.division_id`). A reward spent, an adjustment and a reset belong to no division (null).
3. **A reward comes off the whole order**, both parts, after the offers. It is shared across every line by `private.allocate`. `order_savings.division_id` is null for a reward; a code still belongs to its division.
4. **Cancelling.** The points a reward spent come back only when every part of the order is cancelled. A refund takes back its share of what each part earned, as before.
5. **Who may change it.** Anyone with `promotions.view` in any division sees the programme. Changing it needs `promotions.manage` in **every** active division, with the authenticator code: the admin, or a manager of both. A manager of one division sees the page as *View only*. Adjusting a customer's points needs `customers.manage` anywhere.
6. **Screens.** Admin → Marketing → **Rewards** (`/rewards`) is one page for the business. The old `/kitchen/rewards` redirects there. The Store's *Soon* is gone. The till, checkout, the customer page and the customer's account each show one balance. The FAQ and the draft terms say that both share one programme and one balance.

**Consequences.** Migration 0151:
- drops the `divisions_reward_program` trigger and `reward_programs.division_id`, and keeps one row with a unique index on `(true)`;
- makes `reward_ledger.division_id` and `order_savings.division_id` nullable; a check keeps a code's division required;
- replaces `private.reward_balance` and `private.reward_expires_at` with one-argument versions, and adds `private.manages_rewards()`;
- restates the earn, expire, return and reverse triggers and `private.apply_savings`;
- `api.promotions` no longer returns the programme; the new `api.reward_program()` does;
- `api.save_reward_program(p)` and `api.adjust_reward_points(customer, points, reason)` lose their division argument;
- `api.my_rewards` and `api.customer_rewards` return one `program`.

At a shop server, the programme remains reference data that only syncing changes (ADR-133).

**Tests.**
- pgTAP `28_promotions` (81): one row; a one-division manager cannot change the programme; a Store order earns into the same balance. pgTAP `30_first_admin_hardening`: a new division shares the one programme.
- Vitest: `promotions.test.ts` and `admin-nav.test.ts`.
- e2e `promotions`: a Kitchen-only manager sees the card View only; with the Store too, they can edit it.

## ADR-136 — Adverts: a pop-up or a flyer, the owner's own picture shown whole

**Status: Accepted (owner, 2026-12-26: "6, build it now"). This reverses the 2026-12-22 decision to build adverts after the launch (owner, shown wazobia.market's landing pop-up). It also amends ADR-079's "colour, placement and size settings on banners: rejected": placement is now a choice for adverts. Colour and size are still not settings.**

**Context.** Menu banners (ADR-079) are cropped 16:5 strips with a headline, on the Kitchen menu only. The owner wants to show a whole event flyer, as a pop-up when someone arrives or as a picture in the page.

**Decision.**
1. **Two styles.**
   - **Pop-up:** opens over the page about 0.7 s after it loads, once per browser. The ids already shown are kept in `localStorage` (`mk-adverts-seen`); this list holds no personal data and is not a session. It closes with ✕ (40px), Escape or a tap beside it. It is a native modal dialog, so focus stays inside it and comes back afterwards. It is shown only on the main site's home page and on the Kitchen menu. It never shows at checkout, and never over a dish opened from a `/menu/<slug>` link, because only one window is open at a time.
   - **Flyer:** sits in the page: under the hero on the main site, and above the dishes (with the banners) on the Kitchen menu's All dishes. It is shown whole at its own shape, centred, and at most 560px tall.
   - Menu banners stay as they are.
2. **Where:** the main site, the Kitchen menu, or both. Store pages can come later.
3. **Pictures.** A wide picture is required. A phone picture is optional; without one, phones get the wide picture. Each picture is re-encoded to WebP and its metadata removed. Pictures are never cropped: at most 1600px wide (phones 1080px) and 2000px tall. Each is uploaded on its own before the save, because two pictures could pass the 4.5 MB request limit, and pictures from a failed save are deleted. The page knows each picture's size, so nothing jumps while it loads.
4. **Words.** *What it says* (alt text, required) is read to people who cannot see the picture. The name is for staff only.
5. **A tap opens:** nothing, a Kitchen dish, a Kitchen or Store category, one of our pages (Kitchen menu, Store, FAQ, Create an account), or an `https://` address in a new tab. Every address comes from the app registry. If the dish is no longer for sale or the category is hidden, the picture shows without a link.
6. **Limits:**
   - one pop-up at a time on each page, checked over its dates, so the next one can be scheduled;
   - at most three flyers switched on for each page, newest first;
   - no colour, size or position settings.
7. **Who:** anyone with `promotions.view` in any division sees the adverts. The Kitchen menu's adverts need `promotions.manage` for the Kitchen. The main site's (or both) need `promotions.manage` in every division (as rewards do, ADR-135), with the authenticator code. Every change is audited (`promotion.advert.create|update|archive`).
8. **In Admin:** Marketing → Promotions gets a fourth tile, **Adverts**, after Banners. The list shows a thumbnail, the name, *Pop-up · Kitchen menu*, what a tap opens, the dates, the switch with the state, and a ⋮ menu (Edit, Archive…). **New advert** opens a 460px side panel with:
   - the two pictures side by side (wide, then phone);
   - Style (Pop-up / Flyer, with one line saying what it does) and Where (only the places the person may use);
   - Name and *What it says*;
   - Schedule, with the On switch;
   - *When tapped*.
   Archiving uses the page's confirm, never a dialog over the panel.

**Consequences.** Migration 0152:
- the table `adverts`: cloud-only, since only the websites show adverts, with RLS on and no direct access;
- private functions `advert_places`, `can_manage_advert`, `require_advert`, `assert_advert_room`, `advert_json` and `can_write_advert_image`;
- the APIs `adverts`, `save_advert`, `set_advert_active`, `archive_advert`, and `live_adverts(place)` for anyone;
- storage policies for `product-images/adverts/<uuid>.webp`.

A failed advert read never breaks a page: the page then shows none. Customer pages render per request, so a change shows on the next visit.

**Not included:** Store pages, a fixed order for flyers, click counts, audiences or targeting, video, and adverts on the customer screen at the till (ADR-111).

**Tests.**
- pgTAP `75_adverts` (29): who may change what; picture, words and `https` checks; no extra settings; one pop-up per page over its dates; three flyers; what visitors see, newest first; a link that goes when its dish leaves the menu; archive; audit; the storage rule. `25_launch_readiness` lists the table and `live_adverts`.
- Vitest `adverts.test.ts` (5).
- e2e `promotions`: a Kitchen manager creates a pop-up; a visitor sees it with axe passing, closes it, and does not see it after a reload.

## ADR-137 — Shop-server sync: a site gets only its own staff's sign-in data and writes only its own rows

**Status: Accepted (owner, 2026-12-26: the remediation brief, "fix the two critical sync vulnerabilities first … never weaken auth"; audit MAK-001, MAK-002 and MAK-014; the audit is kept in git history; last present in commit `9593fde`).** Amends ADR-133 points 2 and 9. Who may register a site does not change (OFFLINE_FIRST §13: a manager with `devices.manage` and two-step sign-in). Excluding platform admins was confirmed by the owner on 2026-12-26 (D-5, ADR-145).

**Context.** The audit found two critical defects in the cloud half of Phase L.
- `private.staff_auth_rows()` sent every staff account in the business to any registered site: inactive staff, platform admins, recovery and change tokens included. OFFLINE_FIRST §13 says a site receives "the accounts of staff assigned to it"; ADR-133 §10 says "its own location only".
- `sync.event_in_scope` judged only the incoming row. A site could overwrite or delete rows the cloud or another site owns, rewrite customers, remove audit history and queue email to anyone.

No site was ever registered outside the local machine, and no hosted environment exists, so nothing was exposed (the remediation's fix log, in git history).

**Decision.**
1. **The staff a site receives** (`private.site_staff_users(location)`): active staff whose live roles or grants reach the site's location (`private.staff_member_grants`), never a holder of `staff.manage`. Platform admins always sign in through the cloud, where staff and authenticator management stays (ADR-073).
2. **What is sent:** the auth user rows with every token column blanked (confirmation, recovery, re-authentication, email and phone change), their identities, **verified** authenticators only, and profiles. `sync_hello` and `sync_pull` announce the hash of exactly that set.
3. **What a site may write** (`sync.ingest_verdict` replaces `sync.event_in_scope`):
   - it changes or removes only rows the cloud holds as the site's (the stored row is read);
   - a table with a `location_id` must name it, and it must be the site's (an audit row may have none);
   - an update or delete that the table's own triggers forbid outside sync (`reject_change`, `reject_delete`) is refused: audit history, order events, payments, refunds, stock movements and the like;
   - customers arrive only without a sign-in link or a merge;
   - reward points only on an order the site owns;
   - emails only of the kinds a site sends: order emails for its own order to that order's contact, or a missed-order alert to a kitchen alert recipient. A withdrawal touches only the email of the order it names.
4. **Rows that never change are counted once.** An insert of a row already in such a table is a *duplicate*: not applied, and its side effects (stock levels) not repeated.

**Consequences.**
- A refused event goes to `sync.failures` with its reason, as before. Nothing is dropped silently.
- A till customer edited at the shop in the seconds between its upload and the cloud's copy coming back is refused (the cloud owns it by then). The cloud's version wins and the refusal shows on the site's health page.
- Platform admins cannot sign in at a shop server during an outage. Managers and staff of the location can.
- Still not built: the 72-hour credential limit (Q-29, R-143).

**Built in:** migration 0153. **Tests:** pgTAP `76_sync_security` (38). Run against the old functions, 24 of them fail. `73_sync_engine` is unchanged and passes.

## ADR-138 — A refused refund keeps its amount until it is given back; a goodwill refund never swallows an automatic one

**Status: Accepted (owner, 2026-12-26: the remediation brief, "fix financial and inventory integrity … duplicate refunds, failed provider refunds, staff vs automatic refunds"; audit MAK-006, MAK-018 and MAK-019).** Keeps ADR-090 point 4 and ADR-114 points 4 and 5 as written, and makes them hold together.

**Context.**
- **MAK-006.** A refused card refund (`failed`) freed its amount (`private.refund_committed`). The next order change queued that amount again, while ADR-114 point 4 still let staff give the refused refund back at the counter. In the audit's reproduction, $62.00 was committed on a $50.00 payment. Stripe's success for the new refund then broke `check_refund_total`, so the webhook failed on every retry.
- **MAK-018.** `private.refund_excess` counted staff refunds as money already given back. A goodwill refund of one part therefore swallowed the automatic refund of a part cancelled later, and the result depended on which came first. ADR-114 point 5 says a staff refund lowers what the order costs, which is how `order_due_cents` already counts it.
- **MAK-019.** The sweep looked for an existing Stripe refund only when `attempts > 0`. "Try again" resets the attempts, so a retry after a day could refund twice.

**Decision.**
1. **A refused refund keeps its amount until it is given back another way**, the only way ADR-114 resolves it (`retry_refund` takes only refunds still on their way). `refund_committed` counts `failed` refunds, so no new refund, automatic or by staff, can take that amount again.
2. **`settle_refund`** locks the payment first, as every other refund path does. It refuses when the refunds would no longer fit the payment.
3. **`record_refund_attempt`** never turns a cancelled or succeeded refund into a failed one. A cancelled refund keeps its reason.
4. **The automatic refund** (`refund_excess`) is what the payments hold beyond what the order costs, less:
   - every refund that follows a change and is not given up;
   - for each part, the amount by which its staff refunds exceed what the part still costs.

   A goodwill refund of a collected part therefore leaves the automatic refund of another part whole, in either order. A goodwill refund of a part that is then cancelled is not paid again. The cap of what the payment still holds is unchanged.
5. **The sweep looks up a refund at Stripe by age alone:** after 23 hours, whatever the attempt count (`refundNeedsLookup`).

**Not decided here.** Whether a refused refund may be given back at the counter while the customer has an open chargeback. No written rule covers it; the owner decided on 2026-12-26 to refuse it while the chargeback is open (D-6, ADR-145).

**Consequences.** Finance → Refunds shows a refused refund until it is settled, as before. The order's "refundable" amount no longer includes it. No figure in reports changes: they count succeeded refunds.

**Built in:** migration 0154 and `apps/web/src/lib/payments/stripe.ts` with `stripe-events.ts`. **Tests:**
- pgTAP `77_refund_integrity` (17). Run against the old functions, the audit's figures come back: $50.00 queued instead of $38.00, $62.00 committed on $50.00, $0 instead of $10.00, a cancelled refund turned failed.
- Vitest `stripe-events.test.ts` (3 new).

## ADR-139 — Admin → Orders reads the chosen day to its end, page by page

**Status: Accepted (owner, 2026-12-26: the remediation brief, "fix the Admin Orders history, date filter and exports"; audit MAK-005).** Amends 0031: `api.division_orders` keeps its scope and its order, but no longer stops at 200 rows.

**Context.** Admin → Orders asked `api.division_orders` for every part placed since the start of the chosen day, at most 200, open parts first and then the newest. It kept that day's rows. For any day followed by more than 200 parts, every row returned was newer, so the day showed empty. On local data, 23 December showed 0 of its 316 parts. The tab counts and the export ("every page") used the same cut rows, with no warning.

**Decision.**
1. `api.division_orders` takes:
   - `until`: rows placed before it only, open rows included, so an open part placed after the window is not in it;
   - `offset`;
   - a `limit` of up to 1,000 (was 200).

   The order is open first, then the newest, then the part's label and id. Pages therefore neither overlap nor skip. The caller's rights do not change: `orders.view` at the outlet, and the online-payment rule.
2. Admin → Orders asks for the chosen day (`since` = its start, `until` = its end) and reads every page (`listOrderWindow`, `readAllPages`). Today still lists every open order placed before today. The tab counts and the export come from the same complete list.
3. The page reads at most 20 pages, 20,000 parts, far beyond a day at one shop. Past that, the list says it is cut (`complete = false`) instead of looking whole.
4. The Dashboard's order list uses the same paging (`listOrders`).

**Consequences.** A day with more than 1,000 parts takes one more database call per 1,000. A part placed while the pages are read is kept once.

**Built in:** migration 0155, `apps/web/src/lib/admin/order-pages.ts` and `orders.ts`, the Orders page and `OrdersBoard`. **Tests:**
- pgTAP `78_division_orders_window` (8);
- Vitest `order-pages.test.ts` (4).

On local data, 23 December returns its 316 parts. Before, it returned 0.

## ADR-140 — The pay run fills in a missing total only, and one invoice is one invoice whatever its letter case

**Status: Accepted (owner, 2026-12-26: the remediation brief, "fix financial and inventory integrity"; audit MAK-016 and MAK-017).** Keeps ADR-134 as written, point 3 included: the manager "types the total of any invoice that has none".

**Context.**
- **MAK-016.** `api.pay_suppliers` checked "listed twice" on the id strings. Ids are read in any letter case, so one invoice sent in lower and upper case was paid twice: $100.00 recorded on a $50.00 invoice.
- **MAK-017.** Every invoice in a batch had its total overwritten with the browser's value, before the "no part" skip and so without an audit row. A debt could be written down to nothing and the invoice marked paid.

**Decision.**
1. "Listed twice" is judged on the ids as read. An id that cannot be read is refused.
2. What is left on each invoice is read again from its payments just before its part is recorded. Each delivery is locked.
3. The pay run fills in a **missing** total only. Each one is audited (`inventory.delivery_checked`, "Invoice details entered", with `pay_run` and the batch), whether or not the invoice receives a part. A known total that differs is refused. It is changed through Check delivery, which audits it. The pay run's screen already sends known totals unchanged.

**Not changed.** `receive_delivery` and `save_purchase_order` judge "listed twice" on raw id strings too. There it can only duplicate a line on a direct API call, with no money effect; it is left as a low item.

**Built in:** migration 0156. **Tests:**
- pgTAP `79_pay_run_integrity` (10). Run against the old function, it pays the invoice twice.
- `74_pay_run` (47) passes unchanged.

## ADR-141 — A cancelled part gives back what it sold, less what was taken out as missing

**Status: Accepted (owner, 2026-12-26: the remediation brief, "inventory restoration after cancellation and missing items"; audit MAK-011).** Applies ADR-090 ("items taken out are not put back into stock: they were not there") to cancellations.

**Context.** `api.remove_order_item` writes no movement, by design. But the four ways a part is cancelled each gave back the whole sale:
- `private.transition_fulfillment`;
- `private.customer_cancel`;
- `api.pos_void_unpaid`;
- `private.cancel_unpaid_card_order`.

A part of 3 with 2 taken out returned 3 (42 → 39 → 42, where it should end at 40), and the 2 phantom units could be sold online.

**Decision.** One helper, `private.return_sold_stock(group, note)`, gives back for each line what it sold less what was taken out of it, once per line. The four paths call it in place of their own loop. Their bodies are otherwise unchanged: the migration restates them from the live definitions with only that loop replaced.

**Not decided here.** Whether uncollected Store goods go back to stock (MAK-012, D-2). The owner kept the rule on 2026-12-26 (ADR-145): they stay out of stock until a shelf count. `expire_uncollected` is unchanged.

**Built in:** migration 0157. **Tests:** pgTAP `80_cancel_returns` (7): staff cancel, customer cancel and an unpaid card order each give back sold minus taken out; nothing taken out gives back all, in one movement per line. Run before 0157, three of them fail with the audit's figures. `api.pos_void_unpaid` uses the same helper, and the existing till tests pass.

## ADR-142 — An online scheduled pickup is a time the shop offers

**Status: Accepted (owner, 2026-12-26: the remediation brief, P1 checkout items; audit MAK-009).** This applies the "the database decides" principle to scheduled times. It adds no new rule for customers: the page already offered only these times.

**Context.**
- `api.pickup_times` offers slots on a 15-minute grid, starting at now + `prep_minutes_max` rounded up.
- `private.resolve_cart` checked only that a scheduled time was within the next 14 days and that the outlet was open then.
- A changed form field could therefore place an online order three minutes ahead, past the last-order cutoff and with less than the prep time, or between slots.

**Decision.** For the online channel, `resolve_cart` refuses a scheduled time that is either:
- off the 15-minute grid; or
- sooner than now + `prep_minutes_max` − 15 minutes.

The 15 minutes allow for the time the customer spends on the page: a first slot chosen when the page loaded stays valid for at least a quarter of an hour. The refusal is `MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered`. On it, the checkout reads the pickup times again (`refresh()`) and asks for another time on the pickup field.

**Not changed.**
- **Till orders (pos, phone):** staff still schedule any time within opening hours, for phone and catering orders.
- **The 14-day horizon:** the page offers 3 days and `pickup_times` at most 7. Which horizon is intended is owner decision D-8, together with stock held by far-ahead unpaid orders (MAK-010).
- **Opening at release time:** whether the outlet must also be open at the time the order is released (scheduled time − prep) is not decided here.

**Menus (FR-C-04, MAK-030). Removed 2026-12-27 (owner: no such banners on the pages; the pickup time at checkout says it).** The checkout now also says when ordering is paused. As built on 2026-12-26: the Kitchen's and the Store's pages read `api.pickup_times` and show one amber line under the header when online orders cannot be placed for as soon as possible. It covers three cases:
- **Paused:** the database refuses every online order while paused, for later too.
- **Past the cutoff:** the notice names the first time the customer can order ahead for.
- **No times, or the division takes no online orders.**

**Built in:** migration 0158; `apps/web/src/lib/checkout/actions.ts`.

**Tests:**
- **pgTAP `81_online_pickup_slots` (9):**
  - accepted: the first slot, one slot earlier, 13 days ahead (horizon unchanged), a guest order at a slot, a till phone order between slots;
  - refused: the next quarter hour (sooner than prep), a time between slots.
  - Before 0158, the two refusals fail.
- **Fixture change:** `05_orders` moved its online scheduled order from a whole minute to the hour.
- **e2e:** `kitchen-checkout.spec.ts`, "a pickup time the kitchen does not offer is refused".

## ADR-143 — The health check sees a stalled payments job

**Status: Accepted (owner, 2026-12-26: the remediation brief, monitoring; audit MAK-041).**

**Context.**
- `private.kick_payments_sweep` returns without a word when its Vault secrets are missing, for example on a project restored from a backup. The cron job therefore "succeeds" every minute, and `api.health`, which the uptime monitor reads, said the jobs were fine.
- Meanwhile unpaid card orders were never expired and refunds were never sent. Only Admin's "Payments need attention" banner showed it.
- The restore runbook also said `Deploy` writes the payment secrets again. It writes only the email job's.

**Decision.**
- `api.health` reports `jobs: late` also when `private.payment_work_late()` is true: card payments to expire, or refunds to send, due more than five minutes ago. This is the same test the Admin banner uses (0130).
- With card payment off there is no such work, so nothing changes. The response keeps its two keys.
- The runbook (LAUNCH_READINESS §3) is corrected:
  - the payment secrets are re-created by hand;
  - Storage files are not in database backups and are backed up separately (MAK-042);
  - moving to a restored project needs the project ref changed in code.

**Built in:** migration 0159; `docs/LAUNCH_READINESS.md` §3. **Tests:** pgTAP `82_health_sees_payments` (6). Before 0159, the health and definition checks fail.

## ADR-144 — A migration keeps the previous release working, and CI checks it

**Status: Accepted (owner, 2026-12-26: the remediation brief, migration strategy and rollback; audit MAK-022).** This applies the expand → migrate → contract rule of ARCHITECTURE §9 and DECISIONS (migrations stay backward compatible), which nothing enforced.

**Context.**
- `Deploy` runs `supabase db push` first, then the email function, the Auth settings and the build. The new app is live only minutes later.
- If the build fails, the previous app keeps running on the new schema. A Vercel rollback ("Promote to production") also pairs the previous app with the new schema.
- A migration that drops or renames an `api` function, or a `public` table, view or column, therefore breaks the running app during the release, and rollback does not fix it.
- Twelve migrations so far drop `api` functions, for example 0151, which replaces `save_reward_program` and `adjust_reward_points`. None of them was ever live: no hosted project exists before the first release.

**Decision.**
- From migration 0160 on, a migration does not drop or rename:
  - an `api` function: the old signature stays as a thin wrapper for one release;
  - a `public` table, view or column the running app reads.
- Such a change happens in a later release, once no released app calls it, and the file says so on a line `-- compat: <reason>`.
- `scripts/check-migration-compat.mjs` (`pnpm check:migrations`, part of `pnpm check` and so of CI) refuses any other such statement. Commented-out SQL is ignored.
- Migrations up to 0159 are not checked: they all ship in the first release, which replaces nothing.

**Not decided here.** Moving the build ahead of `db push` in the Deploy workflow would shorten the window and avoid a broken app after a failed build. That is a workflow change for the owner to approve (readiness plan). Running the previous release's end-to-end suite against the new schema in CI is also not built.

**Built in:** `scripts/check-migration-compat.mjs`; `package.json`; `docs/LAUNCH_READINESS.md` §4. **Tested:** a folder of sample migrations. A drop of an `api` function, a renamed column and a dropped column are refused. A commented-out drop, a drop with `-- compat:` and a migration before 0160 pass. The repository passes.

## ADR-145 — Four owner decisions from the audit: shop server setup, chargebacks, the online horizon, customer search

**Status: Accepted (owner, 2026-12-26: decisions D-5, D-6, D-8 and D-9 I-2 of the ten put to the owner after the audit).** The other choices keep what is built; they are listed below, so this record stands without the decisions file (kept in git history; last present in commit `9593fde`).

**Context.**
- **D-5 (MAK-001 follow-up).** Any holder of `devices.manage` at a location, the location manager included, could register a shop server (`api.create_site`). The server then receives the staff accounts of that location, MFA secrets included (ADR-133 §9).
- **D-6 (MAK-006 follow-up).** A refund Stripe refused could be given back at the counter (`api.settle_refund`) while the card payment had an open chargeback. The bank already returns that money, so the customer could be paid twice.
- **D-8 (MAK-009 follow-up).** The checkout offers pickup times for 3 days (`api.pickup_times` with 3). The database accepted online times up to 14 days ahead, so a changed form could book further than the page offers.
- **D-9, I-2 (MAK-072).** `customers.view` (cashiers, division staff, POS supervisors) listed every customer, 50 a page, with email and phone. One staff account could page through the whole list.

**Decision.**
1. **D-5:** only the platform admin (`staff.manage` with no division or location) registers a shop server. `api.create_site` refuses others with `MAKOLA_FORBIDDEN: only the admin sets up a shop server`. Everything else on a shop server (pairing codes, going live, stopping) still needs `devices.manage`. What a shop server receives is unchanged (D-5 A). On Devices, a manager without the admin role sees "The admin sets it up" in place of **Set up**.
2. **D-6:** `api.settle_refund` refuses while the payment has an open dispute, that is any `payment_disputes` row whose status is not `won`, `lost`, `warning_closed` or `prevented` (as the order page counts it): `MAKOLA_TRANSITION_NOT_ALLOWED: this payment has an open chargeback; wait for it to close`. Counter refunds of counter payments are not affected: a counter payment cannot be disputed.
3. **D-8:** an online scheduled pickup is at most 3 days ahead (`now() + 3 days`). Further is refused like any time not offered: `MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered`, and checkout reads the times again ("That pickup time is no longer offered. Choose another."). Till orders keep 14 days. No cap per item, no pay-now, no review list.
4. **D-9, I-2:** below `customers.manage`, `api.staff_customers` is a search:
   - nothing until the search has 3 characters, not counting the like wildcards `%`, `_` and `\`;
   - then the first 50 matches, with no paging (the offset is ignored);
   - `search_only: true`, and `narrow: true` when more matched.
   Admin → Customers then says "Type at least 3 letters of a name, email or phone", and under the rows "More match: type more to narrow the search". Managers (`customers.manage`) keep the whole list with pages and export (ADR-126). The till's lookup (`api.pos_find_customers`: 2 characters, 8 results) was already a search and is unchanged.

**Kept as built (no code).**
- **D-1 (MAK-008):** a supervisor may still void, alone and with a reason, an unpaid till sale whose goods were handed over. The audit log records it.
- **D-2 (MAK-012):** tracked Store goods in a part cancelled as not collected stay out of stock until a shelf count corrects them.
- **D-3 (MAK-013):** shelves are counted only when no orders are open. This is a staff procedure for the staff instructions; the system does not enforce it.
- **D-4 (MAK-020):** the charge kept on a part cancelled as not collected stays out of Reports' sales and tax figures (it shows under Cancellations), while Finance counts its payment. The two are reconciled by hand, with the accountant.
- **D-7 (MAK-070):** a division manager may still raise, receive and pay a purchase order alone. The Finance payments list is reviewed each week; revisit once anyone other than the owner pays suppliers.
- **D-9:** R-129 (the Finance and Reports code window is checked by the app only) is kept. R-65 (one shared limit on wrong pairing codes) is kept: every device is paired before the launch is announced; revisit before a second location opens.
- **D-10 (MAK-076):** the greyed "Soon" labels stay: Delivery, Pay online while card payment is off, Admin modules not built yet, printers.

**Consequences.**
- Copying the customer list below manager now takes many searches.
- A location manager asks the admin to register the shop server.
- A disputed payment is settled once the dispute closes.

**Built in:** migration 0160 (the four functions restated with only these lines added; no signature changes, so `check:migrations` passes); `devices/page.tsx`, `Devices.tsx`, `ShopServer.tsx`, `device-actions.ts`; `customers.ts`, `customers/page.tsx`, `CustomersTable.tsx`; `checkout/actions.ts`. **Tests:** pgTAP `83_owner_decisions` (17); `81_online_pickup_slots` (now 11: the 3-day refusal, and the till at 13 days); `73_sync_engine` (the location manager refused); `76_sync_security` (the admin registers the site); Vitest `customers.test.ts`; e2e `admin-customers` (Kitchen staff search), `admin-devices` (no **Set up** for the manager), `kitchen-checkout` (the new message).

## ADR-146 — Pieces: a size says how many pieces it holds, and orders say the total

**Status: Accepted (owner, 2026-12-26: "Yes, add it").** The idea is OrderDesk's Pieces field; no code was copied.

**Context.** "2 Tilapia" can be read as two pieces or two plates. The kitchen and the counter need the number of plates and the number of pieces, without adding them up in their heads.

**Decision.**
1. A Kitchen size has an optional **Pieces** number, 1 to 999 (`product_variants.pieces`). Empty means it is not counted in pieces, and nothing changes on screen.
2. It is only words. It never changes a price, a quantity, a limit or stock.
3. An order line keeps the number it was placed with (`order_items.variant_pieces`), like its name and price. The database sets it in a trigger on insert; nothing the client sends is used. A line that arrives by sync keeps its number. Orders placed before 0161 have none.
4. One wording, in `lib/catalogue/pieces.ts`: "1 Plate (2 pcs)", "2 Plates = 4 pcs", "3 × 8 Pieces = 24 pcs", and "2 orders = 4 pcs" when the size is the unnamed "Regular". Used on the till, the customer's screen, the kitchen screen and To make, orders in Admin, the menu, cart, checkout, the order page and the order emails. The email function has its own copy (it deploys alone); its test compares the two.
5. To make shows an item's total in pieces only when all its sizes are counted.

**Not built.**
- A PCS column on the paper kitchen ticket: it comes with kitchen ticket printing.
- Stock counted in pieces, and Pieces in the product import and export. An import keeps the number a size has.

**Consequences.**
- On the kitchen screen a container takes a plural: "2 Large Pans", not "2 Large Pan". Other words stay as typed ("2 Large").

**Built in:** migration 0161 (two nullable columns, the trigger, and the functions and view restated with only the pieces added; no signature changes); `lib/catalogue/pieces.ts` and the screens above; `ProductEditor.tsx`. **Tests:** pgTAP `84_size_pieces` (19); Vitest `pieces`, `ticket`, `cart`, `shop`, `render`; e2e `admin-products`.

## ADR-147 — Archived products that nothing ever used can be deleted

**Status: Accepted (owner, 2026-12-27: "do you think i should be able delete archived products? especially when they have no record?"; then "yes, build it, including deleting several at once").** Extends ADR-126 and ADR-129 to products.

**Context.** A product added by mistake could only be archived. It stayed in the Archived list for good, and it kept its category from being deleted, because archived products count as using it.

**Decision.**
1. **Archive first, then delete.** Only an archived product offers **Delete…**. One that both divisions list must be archived in both, and needs someone who holds `catalogue.archive` in both.
2. **Only without a record.** `api.delete_products` (0162) keeps a product that was ever ordered, has a stock movement or stock, is on a purchase order, or is named by a promotion or an advert (archived ones too). An opening stock count is a record: stock history feeds the finance figures.
3. **Several at once.** Up to 200 in a call. Each is decided alone: the unused ones go, the rest stay, and the answer names each with its reason. This differs from the bulk status change (ADR-127, all or none), because keeping some is the expected result here.
4. **What goes with it:** prices, listings, sizes, category links, options links, sold-out switches, photos and their files. Prices still refuse every other delete.
5. **Audited** as `catalogue.product_deleted`, once for each division that listed it, with the product and its sizes.
6. **Not once a shop server has synced.** It may hold a sale or a count the cloud has not seen; that row would arrive for a product that is gone, and the upload would stop there. Then products are only archived (R-147).

**Alternatives.** Deleting automatically after some time, or "delete anyway": both can lose something needed later, and an archived product costs almost nothing to keep. Deleting only this division's listing of a shared product: two rules to explain for a rare case.

**Consequences.** Removing one of a product's extra photos now also removes its file: the storage had no read rule for the folder, so those deletes had silently found nothing. Replaced main and size photos, and category, banner and advert pictures, followed in ADR-148.

**Built in:** migration 0162; `catalogue-actions.ts` (`deleteProducts`), `product-delete.ts`, `DeleteProducts.tsx`, `ProductsTable.tsx`. **Tests:** pgTAP `85_delete_unused_products` (31); Vitest `product-delete`; e2e `admin-products-delete` (3).

## ADR-148 — A picture that was replaced or removed leaves the storage

**Status: Accepted (owner, 2026-12-27: "fix the old photos issue").** Closes R-148. Extends ADR-101, ADR-136 and ADR-147.

**Context.** Old pictures stayed in the storage for good, for three reasons. The storage only deletes files the caller may read, and nobody could read the category, banner and advert folders, so each delete found nothing and reported no error. A product's replaced main or size photo kept its row, so nothing asked for its file to go. Banners never asked either.

**Decision.**
1. **The database decides what may go.** One pair of storage rules covers all of `product-images` (`private.can_remove_picture`, 0163): whoever may change a picture may remove its file, and only while no product, category, banner or advert uses it. A mistaken or forged request for a picture in use removes nothing.
2. **Each save removes what it replaced**, after the new picture is saved. If the removal fails, the save still stands and the failure is reported to us, not to the person.
3. **A product's replaced photos come off it** through `api.remove_replaced_photos`. What customers see stays: a listing's chosen photo, the first photo while a listing has none chosen, the extra photos, and each size's newest. Each removal is audited.
4. **A panel says keep, replace or remove; the server looks up the current picture.** Before, the panel sent the picture's path back. A panel left open while a colleague replaced the picture would now put back a deleted one.
5. **Archived items keep their picture**, because their row still names it. Deleting a category or a product removes it.

**Alternatives.** A nightly job that removes unused files: it needs the secret key and could take a picture uploaded a moment before its save. Removing files with the secret key at each save: one mistake could then delete a picture in use.

**Consequences.** A replaced picture cannot be brought back; upload it again. Pictures replaced before this change are not removed by it. None were left in the local storage.

**Built in:** migration 0163; `lib/admin/pictures.ts` (`removePictures`); `catalogue-actions.ts`, `category-actions.ts`, `promotion-actions.ts`, `advert-actions.ts`. **Tests:** pgTAP `86_remove_old_pictures` (20); Vitest `pictures` (2); e2e `admin-products`, `admin-promotions`, `admin-store`.

## ADR-149 — The landing page is set in Admin

**Status: Accepted (owner, 2026-12-27: "most items change on landing page requires code, i want to make the landing page configurable from administration -> landing"; then "i hope to also be able to set banner images and choose their transitions").** Extends ADR-049, ADR-104 and ADR-107.

**Context.** The landing page's words, pictures, links and categories were in `landing/content.ts`. Each change needed a developer and a release.

**Decision.**
1. **Admin → Administration → Landing page (`/landing-page`), for the admin only** (`platform.manage`, with the authenticator code).
2. **Parts, not a page builder.** Header, top of the page, categories, favorites, banner, footer, and what search engines show. Each has its own fields, with limits the design has room for. Categories, favorites and the banner also move and switch off. The top and the footer always show.
3. **Never colour, size or layout,** as for adverts (ADR-136): the page decides.
4. **One row for each part** (`landing_sections`, 0164). A part nobody saved shows `ORIGINAL` in `lib/landing/landing.ts`, and so does the whole page while the database cannot be read.
5. **A link opens something we know:** a page, a part of this page, a category, or an `https://` address. It is left out while its part is off or its category is hidden, so there are no dead links.
6. **A category card takes its name from Admin → Categories.** Its picture is the page's own, uploaded or the one the site came with; a card without one shows the category's photo, else one of its products'. **What is for sale never changes the page** (owner, 2026-12-27: "the home page is a home page and i don't think it should depend on any new changes, unless explicitly set in admin"; until then a category with nothing for sale was left out, and a category's photo replaced the site's). Only a category hidden or archived in Admin is left out, as it has no page to open. A Store category with nothing for sale keeps its page, which says so.
7. **The top plays the video or shows one to five photos; the banner shows one to five.** With two or more, the admin chooses the transition (fade, slide or zoom) and how long each stays (4, 6, 8 or 10 seconds). Visitors get a dot for each photo and a pause button (WCAG 2.2.2). With reduced motion nothing changes by itself. Only the first photo loads with the page. The words stay the same over every photo. Uploading a video is not offered: a file must fit in 4 MB, and a video needs four encodes made for it.
8. **Nobody's work is written over.** Each part has a version; a save made from an older one is refused.
9. **A replaced picture leaves the storage** (ADR-148). Each save is audited as `landing.<part>_saved`.
10. **What you see is the page.** Admin's small copy and the panels' previews use the site's own components (`LandingBody.tsx`) and styles.

**Not in it.** The phone, address and hours (Settings, Opening hours), flyers and pop-ups (Promotions), the Browse menu, and the FAQ and legal pages. Browse drops "Trending" while favorites are off.

**Alternatives.** Drafts and a publish step: a second state to explain; the preview shows the result before the save. Free blocks of text and pictures: anyone could break the design, on phones above all.

**Consequences.** The header's and footer's words change on the main site, the Kitchen and the Store together. `landing_sections` is cloud-only: on a shop server the editor is refused, like the other online settings.

**Built in:** migrations 0164 to 0166; `lib/landing/`; `app/landing/_components/LandingBody.tsx` and `Slideshow.tsx`; `components/admin/landing/`. **Tests:** pgTAP `87_landing_page` (43); Vitest `landing` (9); e2e `admin-landing` (8).

## ADR-150 — Brands of the Store's products

**Status: Accepted (owner, 2026-12-27: "for store items, just like we have categories, we also need to have brands").** Extends ADR-101.

**Context.** A brand was only text on a product. "Goya" and "GOYA" could be two brands, a brand had no logo or page, and correcting a name meant opening each product.

**Decision.**
1. **Admin → Catalogue → Brands, for the Store only.** The same list as Categories: name, number of products, a switch, and a panel with the name and logo. It is A to Z with a search, as there are about 150, so there is no order to set.
2. **The product's text stays, and the database links it.** Writing `products.brand` finds the brand, whatever the capitals, or makes it. The editor, the import and the previous release all keep working, and nobody has to add a brand first.
3. **The Brand box suggests brands as you type** and offers "Add" for a new one.
4. **A new name shows on all the brand's products.** Its address in the Store stays the same.
5. **Hidden takes away the page, the tile and the filter.** The products stay for sale and still show the name.
6. **Only a brand with no products can be deleted,** counting archived ones; the rest are hidden.
7. **In the Store:** `/brand/<slug>` is the shelf with that brand chosen, with the usual filters. `/brands` lists every brand that has something for sale. The product page and the Brand filter link to them. A brand with no logo shows one of its products.

**Alternatives.** A brand picker that needs the brand to exist: an import would stop at each new name. A brand as a category: a product would need two kinds of category, and the category list would grow by 150.

**Consequences.** A typing mistake makes a new brand; correct the product, then delete the empty brand. Two spellings of one brand ("Mama Choice", "Mama's Choice") are two brands until the products are changed: there is no merge.

**Built in:** migration 0167; `lib/admin/brands.ts`, `lib/admin/brand-actions.ts`, `components/admin/BrandsManager.tsx`, `components/admin/BrandField.tsx`; `app/store/brand/[slug]`, `app/store/brands`, `components/store/ShelfBrowser.tsx`. **Tests:** pgTAP `88_brands` (34); Vitest `store-shop`; e2e `admin-store`, `store-site`, `a11y`.

## ADR-151 — The till finds a saved customer as the cashier types

**Status: Accepted (owner, 2026-12-27: "there is a customer dialog. that dialog looks unecessarily big, not sleek … also, that customer dialog should pop existing customers if exists").** Extends ADR-058 and ADR-096. The owner chose the same partly hidden numbers for the Order side's list the same day.

**Context.** Checkout's Customer window was 760px wide for three fields, with room left empty for a list. It did search, but only from three letters of a name or seven digits, never by email, and it said nothing while searching, when nobody was found or when the search failed. The till saves a new customer without looking for the same number first, so a missed match became a second record.

**Decision.**
1. **One box: name, phone or email.** From three letters, or the last four digits. A row is tapped, or chosen with the arrows and Enter. A whole number that is one customer's picks them at once, also when it is typed for a new customer.
2. **Nobody found: the same words start the new customer.** Enter or **Add "…"** opens name, phone and email in the same window, already filled in with what was typed. A name alone is still enough for a walk-in and saves no record.
3. **The list shows a name and part of the contact:** "(713) •••-0142", or "ef•••@example.com" when that was searched or is all there is. The customer who is picked shows the whole number, as before. This is for eyes on the screen: the browser still receives the whole number, which `customers.view` already allows.
4. **Who may search is unchanged:** `customers.view` at the till's location, with the till unlocked, eight rows at most. Adding someone needs `customers.create`; without it a cashier can give the sale a name only.
5. **The search matches less by accident.** Four to six digits are the end of a number (they matched anywhere, so an area code listed strangers); an email matches from its start only (or "gmail" would list everyone); a search of only `%` or `_` finds nobody (it listed the first eight customers).
6. **The Order side works as it did,** and its list hides part of each number in the same way. It has a name box and a number box, so people found by email are not listed there.

**Alternatives.** Whole numbers in the list: anyone at the counter could read them. The last four digits alone, without the area code: harder to tell two people of one name apart. Picking the first match on Enter: it would put the wrong person on a sale; Enter marks the first row, and a second Enter picks it.

**Consequences.** A number shared by two customers picks nobody: the window says how many have it and offers to show them. A new customer's email is not checked against saved ones while it is typed in the new customer's form, only in the search box. Searches are not limited per minute (SECURITY §5).

**Built in:** migration 0168; `lib/pos/customer-lookup.ts`; `components/pos/CustomerDialog.tsx`, `DialogLine.tsx`, `small-dialog.module.css` and `pickup-label.ts`. **Tests:** pgTAP `89_till_customer_search` (13); Vitest `customer-lookup` (6); e2e `pos-customer` (9, one for the Order side's list and one for Extras), `pos-checkout`, `pos-tender`.

## ADR-152 — The till reads a scan wherever the cursor is

**Status: Accepted (owner, 2026-12-27: "on the pos interface, i am not sure the scan works. can we work on the scan?", with CediPulse POS as the till to learn from).** Replaces point 5 of ADR-096; a scanner is still a keyboard, with no driver and no bridge.

**Context.** A scan worked when nothing else had the cursor and the scanner sent Enter. Otherwise it failed quietly: scanned from the order note, the code was typed into the note and its Enter closed the Customer window; from the customer's name on the Order side it became part of the name; on the locked till it was tried as a password; a scanner that sends Tab, or nothing, added nothing. Small packs carry a short UPC (UPC-E) that never matched the long one saved in Admin.

**Decision.**
1. **The till knows a scanner by its speed.** One listener for the whole till (`useScanner`) takes 6 to 14 digits that arrive faster than a hand can type them: 75 ms a key on average for 8 or more, 35 ms for 6 or 7. A key held down does not count, nor does anything with a letter in it.
2. **Enter, Tab or silence ends a scan.** After 150 ms of silence only a whole barcode counts (8, 12, 13 or 14 digits, the last one right), so a number filled in by a program stays where it is. The Enter or Tab of a scan presses no button and leaves no field.
3. **A code never stays in a field.** Whatever field had the cursor gets back what it held.
4. **A scan adds to the sale in view, or the till says that it did not.** An unknown or sold-out item, an open window ("Close the window, then scan again.") and a payment ("Finish the payment first.") add nothing: two low notes sound, since the scanner beeps for every code it reads. On the locked till a scan does nothing.
5. **One code, all its forms** (`lib/barcode.ts`): leading zeros, UPC-E and its long form, and a code sent without its last digit. The code as it was read comes first; another reading counts only when it points to one item. Admin's product search and Receive items match the same way.
6. **Typed by hand, nothing changes:** a code or a name in the box, then Enter.

**Taken from CediPulse** (ideas, no code): telling a scanner by its speed, one listener for the whole till, cleaning the field, and the forms of a UPC. **Not taken:** scanners on a serial port (a browser cannot read one without the bridge, ADR-029), a prefix set in the scanner (speed is enough), and ignoring the same code twice within 150 ms (scanners have their own setting for it, and two equal packs are two).

**Not included.** Labels from a weighing scale with the price or weight in the code (they start with 2). Letters: a barcode here is digits only.

**Consequences.** A scan finds only what has its barcode in Admin. Someone who typed eight digits at 75 ms a key would be taken for a scanner. Not yet tried with the shop's own scanner (R-149).

**Tests.** Vitest `barcode`, `scanner` (6); e2e `pos-scan` (8), `pos-checkout`, `pos-tender`.

## ADR-153 — Barcode and product code are fields of the product form

**Status: Accepted (owner, 2026-12-27: "you built a dedicated barcode page? no way. look at how ../cedipulse pos simply barcode and product code field on product creation"; "restaurant items may also have barcode and code").** Replaces the first version of the same day, a page for giving barcodes. Changes point 8 of ADR-093: the Kitchen's form has the codes too.

**Context.** No product in the Store had a barcode, so a scan at the till found nothing. The two code boxes stood in the price row without labels at a usual window size, one was called SKU, and the Kitchen's form had none. A SKU did nothing at the till, which never received it.

**Decision.**
1. **Two plain fields, Barcode and Product code (PLU),** under the description on the product form, for dishes and groceries. A product with several sizes or packs has the two for each.
2. **A scan fills the barcode, wherever the cursor is** (`useScanner`, ADR-152): the row in use, else the first with none. One already there is replaced only from inside its box, so a stray scan changes nothing.
3. **It is saved with the product.** A code another product has is refused, under its box, with everything typed kept.
4. **Product code (PLU) is the SKU column.** The export and the import still say SKU, and the import also reads "PLU" and "Product code".
5. **A product code typed at the till adds its item**, for what has no barcode. Capitals and leading zeros do not matter. A barcode comes first, then a product code, then a name. `api.pos_catalogue` carries each size's code (0169).

**Alternatives.** A page to scan pack after pack: built, then removed at the owner's request; one more place for something that belongs to the product. Giving a barcode at the till: a cashier would choose in a hurry, and may not edit products.

**Tests.** pgTAP `90_barcodes` (2); Vitest `barcode`, `checkout`; e2e `product-codes` (4), `pos-scan`.

## ADR-154 — Every category can have a photo

**Status: Accepted (owner, 2026-12-27: "just like how brand has option for image, categories should have some, not just icons").** Extends ADR-068 and ADR-101.

**Context.** Only Store categories had a photo box, and the Categories list drew icons for all of them, so a photo already given was not seen there.

**Decision.**
1. **The photo box is in every category's panel**, Kitchen and Store. The database already took one for both (0091); no migration.
2. **The Categories list shows the photo**, in the icon's tile and at its size.
3. **The Kitchen's menu shows it beside the category's name**, as a small circle in the icon's place. The rows keep their height.
4. **The icon stays:** it is shown until there is a photo, and the till always uses it.
5. **One small image field for brands and categories** (`ImageField`; owner, same day: the large dashed boxes were not liked). Under Name, an 88px tile with the picture, or the icon or first letter until there is one; **Upload**, or **Replace** and **Remove**, beside it. A file can be dropped on it.

**Tests.** e2e `admin-products` (a Kitchen category: photo added, shown in Admin and on the menu, removed, its file deleted), `admin-store`.

## ADR-155 — A click outside closes every side panel of Admin

**Status: Accepted (owner, 2026-12-27: "on admin, all the side modals should close by clicking outside them").**

**Context.** Forms ignored a click outside: some always, some once something was typed, and nothing said why.

**Decision.**
1. **A click outside closes the panel**, on every page of Admin.
2. **With something entered and not saved, the first click says "Not saved. Click again to close."** beside the buttons, and the next one closes. A stray click does not lose a delivery of twenty lines. Typing again starts over.
3. While a save that must finish is under way, a click outside does nothing. From the invoice scanner it goes back to the form, as Escape does.
4. The centred dialogs keep their own rule (`Dialog`).

**How.** `SidePanel` takes `unsaved`: true or false from a form that knows, or `"typed"`, where the panel watches its own fields and buttons.

**Tests.** e2e `admin-products` (Categories).

## ADR-156 — A shared stock tablet for employees

**Status: Accepted (owner, 2026-12-27: "some supplies may be received by an employee and we will have to set up a tablet for those type of tasks, like taking stock").** Extends ADR-027, ADR-080, ADR-112 and ADR-128.

**Context.** Taking deliveries in and counting were in Admin, for managers with an authenticator app. The people who unload and count share one screen and have dirty hands.

**Decision.**
1. **A new kind of device, the stock tablet**, paired from Admin → Devices like a till, on its own page of the staff host (`admin.…/tablet`). It belongs to the location.
2. **A name and a 4-digit PIN open it** (owner's choice). Each person sets their own PIN at the tablet, with their Makola password once; a forgotten one the same way. Easy PINs (1111, 1234) are refused. Five wrong tries wait 15 minutes; ten in a row need a new PIN. Five quiet minutes lock it, and 12 hours at most.
3. **Three tasks: Receive items, Count stock, Room checks** (owner's choice). A person sees those their role gives them. Everything is recorded under their name, with the tablet.
4. **A PIN opens nothing else.** No staff session starts on the tablet. Rights count only inside the tablet's own calls: two permissions of its own, `inventory.tablet_receive` and `inventory.tablet_count`, and what the person already has for room checks. Kitchen and Store staff, managers and the admin have both.
5. **A count is blind:** the tablet never says how many the system expects. Several people can count at once; each item is saved as it is counted. What is not counted stays as it is.
6. **The admin chooses what a finished count does** (owner's choice; Administration → Settings → Stock counts): it waits for a manager, the default, or changes the stock at once. A manager sees what was expected, what was counted and the difference on **Stock → Counts**, and approves or discards it. Sales made since an item was counted are allowed for.
7. **The lock keeps the work.** The same person finds their page as it was; another person starts afresh.

**Alternatives.** A full sign-in with a password for each task: slow on a shared screen. One PIN for the tablet: nobody would know who counted. Counting in Admin only: employees would need manager rights.

**Consequences.** PINs are kept online and copied to a shop server; one set at the shop is passed on (ADR-157). A 4-digit PIN can be watched (R-150). A tablet that is asleep is not reported as offline.

**Tests.** pgTAP `91_stock_tablet` (73); Vitest `tablet`, `stock-counts`; e2e `stock-tablet` (8).

## ADR-157 — The shop server runs the staff apps, and the two sides can ask each other

**Status: Accepted (owner, 2026-12-27: "work on the offline and finish everything … we need to get code work done"; the owner tests on the hardware later).** Finishes the software of Phase L. Extends ADR-045 and ADR-133; ADR-039 stays in force until the pilot (L6) passes.

**Context.** The sync was built, but nothing ran the till on the shop server. Some work crossed the two sides and was simply refused (R-139, R-140), managers kept every right however long the server was cut off (R-143), and pictures stayed online (R-141).

**Decision.**
1. **The staff apps run in a container beside the server's own Supabase** (`infra/site/web.Dockerfile`). The image is built on the server, because the shop's address is written into the pages. It holds no secret key; that arrives at start.
2. **One door: Caddy on port 443**, with three names. `admin.` and `pos.` are the apps. `data.` passes only pictures, realtime signals and signed links to private files; the database's own API is not reachable from the shop's network. Certificates come from Let's Encrypt through Cloudflare DNS. The app calls the gateway inside the server (`MAKOLA_SUPABASE_INTERNAL_URL`), so its own calls need neither DNS nor a certificate.
3. **Two commands**: `configure.sh` for the settings, `update.sh` to set up and to update.
4. **Each side can ask the other to change a row it owns** (`site_requests`, `site_request_results`). The owner does the work with the same functions, as the person who asked, and answers; the page waits up to 12 seconds.
   - The online Admin asks the shop to move, cancel, settle, start or change an order, or take an item out. A customer's cancellation goes the same way.
   - The shop asks the online system to pause or reopen its online orders. The rights are checked again online.
   - The shop does not act on a request older than 10 minutes: whoever asked has moved on.
   - Money taken at the counter is never recorded from afar.
   - A tablet PIN chosen at the shop works there at once, without internet too, and is sent to the online system, which keeps it.
5. **After 72 hours without contact, what needs two-step sign-in is off** on the shop server (`private.my_grants`): refunds, settings, stock corrections, cancelling an accepted order. Selling, cooking, receiving and counting go on.
6. **The cloud flags** a sale at a price that had ended, and work by someone whose access had ended, five minutes being allowed for the change to arrive. With oversells, they are listed under **To check** in Admin → Devices → Shop server.
7. **Accounts are changed online only.** Someone who must choose a password or set up an authenticator app at the shop is sent to the online Admin: the next copy of the accounts would undo it.
8. **Files.** The agent copies the catalogue's pictures down, and sends invoices and asset files up with its device token. It can add a file only for its own location, and cannot read or replace one.

**Alternatives.** The cloud's secret key on the server, for files: refused (ADR-027). Letting both sides write a row: two answers to one question. Building the image elsewhere: a registry and one image per shop, for nothing.

**Consequences.** An update builds for a few minutes on the server, while the shop keeps working on the old version. Files kept online before a shop goes live are not copied to it (R-151).

**Tests.** pgTAP `92_shop_server_requests` (53); Vitest `files`, `shop-request`, `database`, `staff-password`. The package itself in Docker on a development computer, 2026-12-27: a first copy of 5,152 rows and 794 pictures, sign-in, live signals, a pause and order changes in both directions (5 to 10 seconds), a sale while cut off, a hard stop of every container, an invoice going up.

## ADR-158 — Order and Checkout each have their own cart, and groceries have no last-order time

**Status: Accepted (owner, 2026-12-27: "when a cashier is taking an order, they can also switch to checkout, check a customer out, and go back to continue the order"; the owner chose each point below).** Amends ADR-096 points 1 and 4, and FR-P-13.

**Context.** Both sides of the till showed one cart. A cashier who left an order half-taken to serve someone at the counter had to know to press **+** in Checkout first; otherwise two customers were on one sale. And from 15 minutes before closing the till asked "Has the kitchen agreed to take this order?" before it sold a pack of rice, and recorded an override for it.

**Decision.**
1. **Each side has its own cart.** Order holds the one order being taken, with its customer, note and code. Checkout holds its sales and their tabs. The switch moves nothing. The side out of sight shows how many items wait there, beside its name.
2. **An order that is paid before it leaves moves to Checkout with its own button.** A walk-in order with groceries has **Checkout** in place of Submit. The whole order becomes a sale of its own there, on the screen; a sale already there waits in its tab, and Order is empty for the next customer. It keeps its retry key. With six sales waiting it stays where it is and the till says why.
3. **Groceries handed over at the counter are sold at any hour,** with no question and no override recorded (migration 0174, `private.resolve_cart`). Anything the Kitchen makes keeps the last-order time, so a sale with Kitchen food in it still asks. So do groceries someone comes back for (a call-in order), but the question no longer names the kitchen.

**Alternatives.** Tabs on the Order side too, for several half-taken orders: not needed yet. Taking the payment inside Order: two places to pay.

**Consequences.** Migration 0174 must be applied with this version of the app: without it the database refuses late groceries that the till no longer asks about. A half-taken order is lost when the page is reloaded, as a waiting sale is (R-82).

**Tests.** pgTAP `41_sell_at_counter` (29); Vitest `sales.test.ts`; e2e `pos-checkout` (an order beside a sale, moving it, groceries after closing) and `pos-scan`.
