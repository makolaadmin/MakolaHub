# Makola Platform — Project Master

> **The authoritative project document.** Where another document conflicts with this one, this one wins until the conflict is resolved and both are updated.
>
> Status: **Phase 0 (discovery and specification) complete, with the architecture review done; pending the owner's second review round. Phase 1 has started (2026-12-19):** the workspace, hostname routing for all five hosts, the landing page reproduction and the database for the business structure, permissions, catalogue, inventory, customers and the order core (migrations 0001–0009), the UI foundations (themes, primitives, POS shell, component gallery) and authentication with unified staff identity (migration 0010; customer sign-in shared by Kitchen and Store, one staff sign-in across `admin.` and `pos.`, workspaces, handoff, TOTP; 351 pgTAP tests in total) are built and tested locally. Development runs on `localtest.me` (R-30). The deployment pipeline, launch gate and monitoring for staging and production are ready in the repository (M1.9, ADR-048) and wait on the owner's hosting accounts (DOMAIN §7, Q-37 to Q-39; the pipeline was reworked by the pre-deployment audit, ADR-081). The landing page was refreshed to the storefront look with real catalogue products that open Kitchen and Store product pages, and one cart shared by the landing page and both customer sites (ADR-049); online checkout is not built yet. M1.1–M1.9 are in progress; all wait on a first CI run, and M1.6 also on Safari and Linux hosting checks. See the [roadmap](IMPLEMENTATION_ROADMAP.md#progress-2026-12-20). **An offline-first hybrid architecture was approved on 2026-12-20** ([OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md), ADR-044 to ADR-046), to be built after K1 (Phase L). Until its pilot passes, the platform is cloud-dependent (ADR-039). **Unified staff identity** (one staff sign-in for every staff application, workspaces, ADR-047) was designed on the same day; its cloud part is built and verified locally (M1.8).
> Last updated: 2026-12-19 (v2, after the [architecture review](ARCHITECTURE_REVIEW.md) and the owner decisions of that day).

## 1. Document map

| Document | Answers |
|---|---|
| **PROJECT_MASTER.md** (this file) | What we are building, why, for whom, how we will know it is done |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the system is structured: apps, packages, routing, backend, deployment |
| [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | Every table, relationship, constraint, RLS policy, order lifecycle |
| [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md) | Roles, permissions, division access, sessions, cookies, CORS, sensitive operations |
| [FUNCTIONAL_REQUIREMENTS.md](FUNCTIONAL_REQUIREMENTS.md) | What each actor can do, with release targets |
| [UI_UX_DESIGN_SYSTEM.md](UI_UX_DESIGN_SYSTEM.md) | The designs to reproduce (landing page, reference storefront, POS), the KDS, tokens, components |
| [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md) | Kitchen Display System, device pairing, print jobs and routing, the Makola Local Bridge, outages, installation |
| [DOMAIN_AND_ENVIRONMENT_SETUP.md](DOMAIN_AND_ENVIRONMENT_SETUP.md) | Local subdomains, env variables, DNS, HTTPS, Supabase redirects, location network, troubleshooting |
| [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) | Milestones, dependencies, acceptance criteria, launch gates |
| [LAUNCH_READINESS.md](LAUNCH_READINESS.md) | Launch gates and who closes them; uptime monitor, restore drill, rollback, outage fallback runbooks; what the privacy notice must cover; [LAUNCH_DAY.md](LAUNCH_DAY.md) is the one-page launch-day checklist |
| [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) | **Approved; software built 2026-12-25 on a simpler design (ADR-133, §0.1), hardware checks and pilot open:** offline-first hybrid with a Local Operations Server per location; data ownership, synchronization, offline POS limits, inventory integrity, backups, security and cost comparison |
| [BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md](BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md) | Placeholder: offline and ownership rules for procurement, receiving, assets and maintenance, pending their brief (Q-33) |
| [DECISIONS.md](DECISIONS.md) | Architectural decisions (ADR-001 to ADR-080) and their status |
| [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md) | Questions for the owner, risks, lessons from the reference app |
| [ARCHITECTURE_REVIEW.md](ARCHITECTURE_REVIEW.md) | The 2026-12-19 review: 43 findings, their corrections, owner decisions, open questions |

## 2. Business objectives

Makola Marketplace is an African grocery and food business in Houston, Texas. It operates two divisions from one location:

- **Makola Kitchen**: prepared West African food for pickup (and possibly delivery).
- **Makola Store**: African groceries, produce, meat and fish, bakery and household goods.

Objectives:
1. **Sell Kitchen food online** with an ordering experience that is fast and mobile-friendly, and run Kitchen operations (menu, orders, preparation) from one back office.
2. **Take counter and phone orders** through a POS that sells from both divisions in one transaction.
3. **Run the kitchen from one queue.** A Kitchen Display System shows every Kitchen order, from any channel, exactly once. Later, tickets and receipts print automatically without a browser.
4. **One source of truth.** One catalogue, one customer base with one sign-in for both divisions, one order system and one set of staff accounts. No re-keying between systems.
5. **Open the Store with the Kitchen** (owner decision 2026-12-22, ADR-083: groceries sell online from launch day, with one checkout for food and groceries), and grow into further locations without rebuilding the platform.
6. **Keep the brand.** Preserve the existing landing page exactly, give the Kitchen storefront and the back office the reference app's look, and reuse the POS design the owner likes.

## 3. Product vision

A customer visits `makolamarketplace.com` and chooses the Kitchen or the Store. Kitchen food is ordered online at `kitchen.makolamarketplace.com`. The customer signs in once and is signed in on the Store too.

A cashier at `pos.makolamarketplace.com` can ring up jollof rice and a bag of gari in one sale, and the customer pays once:
- the jollof appears on the Kitchen display, next to the online orders, as ticket `1042-K`;
- the gari goes to the Store and never appears on the Kitchen display.

Staff work in a separate back office at `admin.makolamarketplace.com` with their own accounts. Managers run their own division and nothing else, and the owner sees everything. Adding the Store, a second location, a delivery app or a supplier portal later means adding to the same platform, not building a new one.

## 4. Business divisions and confirmed facts

| Fact | Value | Source |
|---|---|---|
| Location | 9051 West Bellfort (Ave or St, **to confirm**, Q-08), Houston, TX 77031 | Landing page; reference seed |
| Phone | (713) 995-4343 | Landing page |
| Timezone | America/Chicago | Landing page script; reference app |
| Currency | USD | Reference app |
| Hours (landing page) | Mon–Sat 9:00 AM–9:00 PM; Sun 11:00 AM–9:00 PM | Landing page (Kitchen hours to confirm, Q-09) |
| Sales tax | 8.25% Houston combined (prepared food); grocery treatment unconfirmed | Reference app notes, **accountant to confirm** (Q-04) |
| Kitchen fulfillment | Pickup confirmed; delivery to confirm (Q-03) | Reference app |
| Kitchen menu categories (reference) | Jollof Rice, Fried Rice, White Rice, Waakye, Chicken, Beef, Goat Meat, Fish, Soups, Stews, Sides, Snacks, Drinks, Desserts, Family Meals, Catering | Reference seed (to confirm) |

Divisions are rows in `divisions`, not hard-coded enums, so a third division needs no schema change.

## 5. Applications and domains

| Application | Production | Local | Responsibility | Phase |
|---|---|---|---|---|
| Landing | `makolamarketplace.com` (`www` → apex) | `localtest.me:3000` | Brand site; exact reproduction of the reference landing page; entry to Kitchen and Store | 1 |
| Kitchen | `kitchen.makolamarketplace.com` | `kitchen.localtest.me:3000` | **Customers only.** Online ordering in the reference storefront style (ADR-041): menu, sidebar, account panel, cart, checkout, tracking, account, Favourites | 2–3 |
| Store | `store.makolamarketplace.com` | `store.localtest.me:3000` | **Customers only.** Groceries (M5.2); holding page in production until launch (ADR-083), with the same customer sign-in as the Kitchen | 5 |
| Back office | `admin.makolamarketplace.com` | `admin.localtest.me:3000` | **Staff only** (ADR-042). Kitchen management at `/kitchen` (catalogue, orders, Kitchen display setup, customers, staff, reports, settings); later `/store` and `/platform`; devices, printers and print routes. Paired KDS displays at `/kds` | 2–3 |
| POS | `pos.makolamarketplace.com` | `pos.localtest.me:3000` | **Staff only.** Division-neutral cashier register across Kitchen and Store; customer selection; order submission, history and the unpaid list. Card-present payments and cash drawer: Phase 6 | 2 (foundation), 6 (advanced) |

All five hosts are served by one Next.js deployment through centralised hostname routing (ADR-003). Customer and staff audiences never share a host. Future apps (`delivery.`, `suppliers.`) are one registry entry each.

The **Makola Local Bridge** is a small Windows service at the location, proposed in ADR-029 and not yet approved. It connects out to the platform and drives the receipt and kitchen printers (later cash drawers). It is not a website. Full setup: [DOMAIN_AND_ENVIRONMENT_SETUP.md](DOMAIN_AND_ENVIRONMENT_SETUP.md).

## 6. Platform architecture (summary)

- **One Supabase project per environment**: Postgres with RLS, Auth, Storage. Shared by every app.
- **Outlets.** Each division at each location is an outlet (`division_locations`). Settings, hours, prep stations, availability, stock, KDS screens and fulfillment groups belong to an outlet, so a second location needs no restructuring (ADR-024).
- **Unified catalogue.** Global `products` and `product_variants` hold identity. **Division offerings** hold channels, tax and fulfillment. Availability and stock are per outlet. **Effective-dated prices** are per (offering, variant), with an optional per-location override. **No price exists on the global product** (ADR-005/006).
- **Unified orders.** One `orders` row per customer transaction, split into **fulfillment groups** per outlet, each with its own status, version and print state. Items are immutable snapshots (ADR-007). Each order has a unique `order_ref` and a short display number for the counter (ADR-025). Scheduled and unpaid groups are held until released (ADR-026). Placed orders are never amended; additions are linked add-on orders (ADR-034).
- **One order core.** Every channel (online Kitchen, online Store, POS, future integrations) calls `api.place_order`. It reprices, validates, allocates discounts and tax (ADR-032), and creates the order atomically and idempotently. Displayed totals come from the same pricing function (`api.quote_cart`) (ADR-008).
- **Kitchen Display System.** One live queue of Kitchen fulfillment groups from every channel, rebuilt from snapshots so realtime events can never create duplicates. The KDS cannot create or edit orders (ADR-028).
- **Devices and printing.** KDS displays, the Local Bridge and (if approved) POS terminals are registered devices with hashed, rotatable, revocable tokens (ADR-027). Print jobs are created inside the order transaction with a dedupe key and are printed by the bridge, which connects outbound only (ADR-029, ADR-030).
- **Identity.** One customer sign-in for Kitchen and Store through an HttpOnly cookie read only by the server. Staff have separate accounts with username sign-in, a 12-hour session cap and MFA for privileged roles (ADR-040). **One staff account and one sign-in reach every authorized staff application**: staff land on their default workspace or straight into Makola Admin (every management module, in one grouped sidebar) or Makola POS, and move between them with a compact app switcher through a secure handoff between host-only sessions (ADR-047, ADR-050).
- **Outlet-scoped RBAC**, enforced by set-based SQL functions used in RLS, RPCs and the UI. Staff see only their outlet's part of a mixed order (ADR-012, ADR-036).
- **Realtime** carries data-free signals only; clients refetch through RLS (ADR-038). There is **no offline mode**: during an internet outage the location follows a manual fallback (ADR-039). A Local Operations Server per location, with single-writer synchronization to the cloud, is **approved, and its software is built** (ADR-044 to ADR-046, simplified by ADR-133, Phase L). It stays on trial, and ADR-039 applies, until the hardware checks and the pilot (L6) pass.
- **Monorepo**: `apps/web` plus packages `config`, `domain`, `database`, `auth`, `ui`, `print`. `apps/bridge` is added only after ADR-029 is approved (ADR-002).

Details: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md).

## 7. Requirements

### 7.1 Functional
Summarised by actor. Full, traceable list: [FUNCTIONAL_REQUIREMENTS.md](FUNCTIONAL_REQUIREMENTS.md).

- **Customers:** browse the Kitchen menu with Kitchen prices in the reference storefront style, configure items, cart, checkout as guest or account, pickup (delivery if confirmed), pay at pickup (online card when approved), confirmation, live tracking, account, history and Favourites. One sign-in works on the Kitchen and, later, the Store.
- **Cashiers:** sign in to the POS with a username, browse both divisions with division badges and prices, build a cross-division cart, choose or create a customer, submit, confirm, view history and unpaid orders.
- **Kitchen staff:** work every Kitchen order (online, POS, phone) on the KDS through accept → prepare → ready → complete, with undo; 86 items; pause online ordering; record pickup payment.
- **Kitchen managers:** create and manage Kitchen products, prices, categories, modifiers, images; settings; Kitchen staff; reports.
- **Location managers:** devices (KDS displays, bridge, terminals), printers and print routes for their location.
- **Platform admins:** everything, plus tax, roles across divisions, division activation.

### 7.2 Non-functional

| Area | Requirement |
|---|---|
| Performance | Menu page LCP p75 < 2.5 s on mid-range mobile over 4G; `api.quote_cart` p95 < 150 ms; `api.place_order` p95 < 800 ms; POS tile tap → cart update < 100 ms (client) |
| Availability | Target 99.9% monthly (bounded by Vercel and Supabase SLAs); health checks per host |
| Security | OWASP ASVS L2 as the target baseline; RLS on every table; server-side pricing; MFA for privileged roles; secrets never in client bundles; CSP enforced |
| Privacy | Collect the minimum PII; no card data on our servers or on local devices; customer data visible only to the customer and authorised staff of the relevant division; KDS tickets show first name and initial only |
| Accessibility | WCAG 2.2 AA (landing page contrast exceptions pending Q-12) |
| Responsiveness | Customer UI mobile-first (≥ 360 px). POS tablet-first (1024–1366 px landscape) and usable on phones. Dashboard desktop- and tablet-first. |
| Reliability | Idempotent order and payment processing; no lost orders on network retry; optimistic concurrency on status changes; KDS updates within 2 s typically and 15 s at worst, never duplicated; zero duplicate automatic prints (gate G-9); no offline claims (ADR-039) |
| Data integrity | Foreign keys, CHECK constraints, exclusion constraints, immutable snapshots, append-only ledgers |
| Recoverability | Daily backups (Supabase Pro), point-in-time recovery evaluated at launch; restore drill before launch |
| Maintainability | Strict TypeScript; enforced package boundaries; migrations as the only schema path; generated schema snapshot; docs updated with code |
| Observability | Structured server logs with request ids; Sentry with a PII scrubber; uptime monitoring |
| Internationalisation | English only and USD only at launch; currency and timezone stored explicitly so this can change later |

## 8. Technology stack and principles

| Layer | Choice | Version policy |
|---|---|---|
| Runtime | Node.js 24 LTS | Matches the dev machine (24.7.0) and Vercel |
| Framework | Next.js 16 (App Router, `proxy.ts`, Server Components, Server Actions) | Pin an exact version at M1.1. The reference used 16.3.7; take the latest 16.x patch at that time. |
| UI | React 19.2; CSS Modules + CSS custom-property tokens (no Tailwind, ADR-019); Lucide icons; `next/font` self-hosted fonts | |
| Language | TypeScript 5.x, `strict` | |
| Validation | Zod 4 (shared schemas in `@makola/domain`) | |
| Backend | Supabase: Postgres 17, Auth, Storage, Realtime, Edge Functions, `pg_cron` | `@supabase/ssr` + `@supabase/supabase-js` (latest compatible at M1.1) |
| Payments | Stripe (Phase 3, when approved) | |
| Testing | Vitest, pgTAP via `supabase test db`, Playwright | |
| Tooling | pnpm 11 workspaces, ESLint 9 flat config, Prettier, GitHub Actions | |
| Hosting | Vercel (one project), Supabase Pro (us-east-1), Cloudflare DNS-only (to confirm) | |
| Local Bridge (proposed, ADR-029) | Node.js LTS + TypeScript as a Windows service (WinSW), signed MSI; ESC/POS over TCP 9100 and the Windows spooler; SQLite journal. .NET fallback | Decided after the hardware spike (M3b.1) |

**Architectural principles**
1. One platform, one database, one order core. Divisions are data.
2. The database is the final authority on prices, availability, permissions and state transitions.
3. Explicit context: the division and app are always known and server-derived, never guessed.
4. Immutable history: orders, payments, stock movements and audit entries are never rewritten.
5. Least privilege, scoped by outlet; defence in depth. Customer and staff identities never mix.
6. Prefer simple, proven structures. Add abstraction only for a demonstrated need.
7. Reproduce the owner's designs faithfully; do not reinvent them.
8. Keep documentation true: a feature is not done until its docs and tests are.
9. Operational screens are views, not channels. The KDS and the bridge never create orders; only `api.place_order` does.
10. Never claim more resilience than is built. Outages are handled by a written manual fallback, not by implied offline support.

## 9. Acceptance criteria

### 9.1 Phase 0 (this deliverable)
- [x] Both reference projects inspected; findings documented.
- [x] Landing page and POS designs documented with exact values ([UI_UX_DESIGN_SYSTEM.md](UI_UX_DESIGN_SYSTEM.md)).
- [x] Independent architecture designed for Kitchen, Store and POS.
- [x] Ten documents created in `docs/`; cross-checked for contradictions.
- [x] No runtime or build dependency on either reference directory. The repository contains documentation plus one copied media file (ADR-018); `check:independence` enforces this from M1.1.
- [x] Architecture review completed (2026-12-19): local hardware and KDS architecture documented, KDS with several order sources modelled, 43 findings corrected in the documents, ADR-024 to ADR-042 recorded.
- [x] Owner decisions of 2026-12-19 applied: customer single sign-on with separate staff accounts (ADR-040, ADR-042), POS username sign-in (ADR-013), reference storefront style (ADR-041), landing details (ADR-018).
- [ ] Owner review, first round: remaining open questions (Q-01 to Q-04, Q-07 to Q-09, Q-11, Q-12, Q-14).
- [ ] Owner review, second round: Q-15 to Q-25; ADR-029 and ADR-031.

### 9.2 Platform foundation (end of Phase 1)
- The landing page is served at `localtest.me:3000` (development root since M1.8, R-30) and matches the reference visually and behaviourally.
- The Kitchen is served at `kitchen.localtest.me:3000`. The Store is served at `store.localtest.me:3000`. The back-office and POS hosts have staff sign-in.
- Hostname routing is centralised. Apps link to each other only through `getAppUrl`.
- Database schema, RLS and order core pass their pgTAP suites.
- A customer signed in on the Kitchen is signed in on the Store; staff sign in separately with usernames on `admin.` and `pos.`; no session token is readable by JavaScript. Supabase redirect URLs are configured for local, staging and production.
- Staging runs on real subdomains over HTTPS. Production DNS and certificates are in place.

### 9.3 First usable Kitchen release (end of Phase 3), owner walkthrough
1. As a guest on a phone, order two dishes with options for pickup. Receive the confirmation email. Track the order. The storefront looks like the reference storefront, with the sidebar and account panel.
2. Create a customer account on the Kitchen, save a Favourite, then open the Store site and see that you are already signed in. Open `admin.` and `pos.` and see that they still ask for a staff sign-in. Sign in once as a manager who also sells: land on your default workspace, switch to the POS from the account menu without signing in again, then sign out and confirm both are signed out.
3. As Kitchen staff on the paired KDS, see the online order arrive, accept it, start it, mark it ready (the customer receives a "ready" email), undo and redo the ready, record payment, complete it.
4. As a Kitchen manager, create a new dish with two sizes and a modifier group, publish it, see it on the storefront and the POS, change its price, and see that an earlier order still shows the old price.
5. As a cashier, ring up a Kitchen dish plus a Store item in one order. The KDS shows the Kitchen item as ticket `1042-K` in the same queue as the online orders, with a note that the order also has Store items. The Store item never appears on the KDS. The POS history shows both.
6. Turn off the KDS tablet's Wi-Fi for two minutes while an order is placed. The screen shows "Offline" and disables its buttons; when Wi-Fi returns, the new order appears once, with no duplicate.
7. As a Kitchen manager, confirm there is no access to Store management or to the Store item's details.
8. Mark bottled water unavailable in the Kitchen and confirm the Store offering is still sellable at its own price.
9. Attempt to submit an order with a tampered price (test tool): it is rejected or repriced.
10. Lose the network during submit, then retry: exactly one order exists.
11. Walk through the internet outage fallback with the staff (gate G-10).
12. *(Only if printing is in K1, Q-16.)* The Kitchen ticket prints automatically once; a reprint is labelled REPRINT; unplugging the printer mid-service shows a failed or unknown job on the KDS, never a silent loss.

## 10. Development phases

| Phase | Goal | Exit criterion |
|---|---|---|
| 0 | Discovery and specification | Owner approves documents |
| 1 | Platform foundation: repo, hosts, schema, auth, UI foundations, landing, infrastructure | §9.2 |
| 2 | Kitchen app (back office, catalogue management, storefront, checkout, orders), device framework and **KDS**, POS ordering foundation | Milestones M2.1–M2.8 accepted |
| 3 | Kitchen operational refinement, security review, then the **launch of the Kitchen and the Store together** (ADR-083), after Phases 4 and 5 | Launch gates G-1…G-8 and G-10; §9.3 walkthrough |
| 3b | Hardware printing: spike, print core, Local Bridge, pilot (after K1 unless Q-16 moves it earlier; needs ADR-029) | Gate G-9; pilot signed off |
| L | Local Operations Server and cloud synchronization (approved; after K1, with the L2 schema before K1) | Gates G-11 to G-13; pilot signed off |
| 4 | Store preparation review | Written confirmation that no restructuring is needed |
| 5 | Store implementation and the joint checkout, before the launch (ADR-083) | Milestones M5.1–M5.7 accepted |
| 6 | Advanced POS | Card-present payments, drawer, PIN unlock, refunds |

Detailed plan: [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## 11. Reference projects (read-only)

| Directory | What it is | What we take | What we do not take |
|---|---|---|---|
| `../makolalandingpage` | Static `index.html` (inline CSS, 556 lines), `script.js` (vanilla JS, 130 lines), `assets/` (13 JPEGs, 1 MOV; 29 MB) | Exact visual and behavioural specification; brand media assets (copied and optimised, ADR-018) | Source code (re-implemented) |
| `../makola` | Next.js 16.3.7 + Supabase single-restaurant Kitchen app ("Makola Deli"): storefront, admin, KDS, POS; 83 migrations; never deployed to the public (reference HANDOFF) | The `/pos` design language (Flat POS) for the POS and KDS; the **rendered admin style** for the back office (ADR-043); the **rendered storefront style** for the Kitchen storefront, including the sidebar and account panel (ADR-041, specified from the running page and its styles); proven patterns as ideas: server-side pricing, immutable snapshots, idempotency keys, permission catalogue, MFA in RLS, hashed device tokens, hint-coded errors, migration discipline | Code, schema, single-tenant model, global product price, monolithic order, configurable workflows, the leftovers and contrast failures in its styles |

Both directories must never be modified, renamed, moved, imported or added to this workspace (ADR-001).
