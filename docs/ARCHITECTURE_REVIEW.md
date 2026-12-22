# Architecture Review (Phase 0, review 1)

> Date: 2026-12-19. Status: **complete; corrections applied to the authoritative documents.** Open items are listed in §7 and in [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md).
>
> This review was triggered by three new owner requirements:
> 1. local hardware integration and a Kitchen Display System;
> 2. a KDS fed by every order source;
> 3. a request for a thorough review of the whole foundation before implementation.
>
> Owner decisions received during the review are recorded in §5.

## 1. Scope and method

**Reviewed:** all ten Phase 0 documents, every ADR (001–023), the open questions and risks, and the owner's requirements. These cover:
- division pricing;
- greenfield independence;
- domains;
- the unified POS;
- hardware and printers;
- the multi-channel KDS.

**Method:**
1. **Requirement tracing.** Each owner requirement was followed through every document that should implement it: functional requirement → schema → function → permission → roadmap acceptance criterion. Gaps and contradictions were recorded.
2. **Invariant check.** The core promises (no price on products, division-scoped everything, one order core, immutable history, independent statuses) were tested against each table and function for ways they could be broken.
3. **Scenario walk-throughs:**
   - a mixed POS order;
   - an online order paid by card;
   - a scheduled order;
   - a coupon on a mixed order;
   - a partial refund;
   - a weighed grocery item;
   - a cook's accidental "ready" tap;
   - two screens bumping the same ticket;
   - a printer out of paper;
   - a bridge crash mid-print;
   - an internet outage;
   - a second location;
   - a partner integration retrying a webhook.
4. **Security pass.** Every actor (anon, customer, division staff, cashier, supervisor, admin, device) against every table and function. The checks covered RLS performance, cross-division leakage and session handling.
5. **Scale pass.** More locations, stations, screens, channels and order volume.

**Severity scale:**

| Severity | Meaning |
|---|---|
| **High** | Breaks a stated requirement, loses or corrupts data, or would force reshaping core tables later |
| **Medium** | Wrong behaviour in specific cases, or a design that becomes costly to change later |
| **Low** | Inconsistency or unclear wording that would mislead an implementer |

## 2. Summary

The foundation holds. Each of the following was confirmed sound and kept unchanged:
- product identity separated from division selling configuration;
- effective-dated prices;
- the single order core with server pricing and idempotency;
- immutable snapshots;
- parent orders with per-division fulfillment groups;
- hostname routing in one deployment.

The review found **43 issues: 12 High, 19 Medium and 12 Low.** All of them are corrected in the documents. The most important are:

1. **No printing architecture and no device identity existed.** Printing appeared only as a Phase 6 bullet, and the only device concept was a POS-specific table. → [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), ADR-027, ADR-029, ADR-030.
2. **The "prep board" was not a KDS.** It had no device mode, no multi-screen support, no explicit channel-agnostic rule and no disconnection behaviour. → ADR-028.
3. **Unpaid card orders and future scheduled orders would have reached the Kitchen immediately.** → the `held` status (ADR-026).
4. **Contradictions:** in order numbering (F-01), in the Store's "inactive" flag versus selling Store items on the POS (F-02), and in how counter sales complete (F-03).
5. **Single-location assumptions** were built into divisions, settings, availability, staff scope and numbering. → division-locations (ADR-024).
6. **The RLS helper ran once per row**, and division staff could read whole-order totals of mixed orders. → set-based helpers and division projections (ADR-036).

## 3. Verified sound (no change)

| Area | Why it holds |
|---|---|
| Global product + division offering + effective-dated price | Answers every price question by division. No universal price exists. History is preserved by construction. |
| Explicit division in the cart; never resolve ambiguity silently | Every line carries `offering_id`; the POS shows a tile per offering; the server re-validates |
| One order core (`api.place_order`) with server repricing, idempotency keys and `MAKOLA_PRICE_CHANGED` | Every channel uses one path. Proven in the reference. |
| Immutable items and append-only ledgers with a mutable-column allowlist | New columns are protected by default |
| Parent order + fulfillment groups; payments at order level | One receipt and one payment, with separate fulfillment per division. Exactly the KDS requirement's model. |
| Hostname routing in one Next.js deployment with an exit path | Meets the one-port local requirement; splitting later is cheap |
| `public`/`api`/`private` schemas, migrations-only, generated snapshot | Fixes the reference app's "find the latest function" problem |

## 4. Findings and corrections

### 4.1 Contradictions

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-01 | High | `orders.order_number` was declared `unique`, but generated from a counter that resets every business day (`MK-1042`). The risks document said the number is unique only within a day. | Order placement fails on the second day when the number repeats, or the counter can never reset | Globally unique `order_ref` (`MK-261219-1042`); `UNIQUE(location_id, business_date, daily_number)`; a non-unique short `display_number` for calling out (ADR-025) | DATABASE §7.2; UI_UX; FR |
| F-02 | High | The Store division was `is_active = false` until Phase 5. Yet the POS must sell Store items at P1 (FR-P-02/08, Q-14), and RLS showed catalogue rows only for active divisions. | The POS cannot sell Store items, or activating the Store also opens online Store ordering | Separate **operating** (`divisions.is_active`) from **channel enablement** per outlet (`online_ordering_enabled`, `pos_enabled`) (ADR-033) | DATABASE §3, §14 |
| F-03 | High | Counter sales had three versions. The database doc said a Store counter group starts `ready` unless paid. FR-P-09 submitted POS orders unpaid. The workflow said "completed when handed over and paid". No transition was defined to complete it after payment. | Store groups stuck in `ready`; orders never `completed`; reports wrong | `counter_handover` groups are created `completed`. Payment is tracked independently, with a POS "Unpaid" list. | DATABASE §7.4; FR-P-08/21; workflow 8.2 |
| F-04 | Medium | "A pickup group cannot complete while unpaid" was a hard rule, which conflicts with the requirement that payment and fulfillment are independent | Statuses coupled; awkward for credit or house accounts later | A configurable gate per outlet (`require_payment_before_handover`, default on, Q-22). Statuses stay independent. | DATABASE §3, §7.4 |
| F-05 | Medium | ADR-011, FR-S-04 and M2.6 specified a dashboard "prep board". The new requirement is a KDS with displays, several sources and recovery. | Two overlapping features, or a KDS missing device, recovery and multi-screen behaviour | The KDS (ADR-028) replaces the prep board; staff mode keeps the dashboard use | Hardware doc §7; FR-K; roadmap M2.6 |
| F-06 | Medium | `pos_devices` existed only for POS terminals, while KDS screens and bridges also need identities | Three parallel device mechanisms | One `devices` table with kinds and capabilities (ADR-027) | DATABASE §6 |
| F-07 | Low | `orders.origin_app` allowed `landing`, which cannot place orders. There was no value for integrations. | Invalid data allowed | Values are `kitchen`, `store`, `pos`, `integration` | DATABASE §7.2 |
| F-08 | Low | ADR-012 required MFA for `finance.*` permissions, which do not exist | Misleading for implementers | MFA flags live in the permission catalogue only (ADR-036 note) | DECISIONS |
| F-09 | Low | `api.kitchen_board` appeared in the database and security docs with different scopes | Inconsistent implementation | Replaced by `api.kds_board` (staff or device) and `api.division_orders` | DATABASE §13; SECURITY §5 |

### 4.2 Missing business logic

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-10 | High | No hold state existed. FR-C-21 says a card-paid order reaches the Kitchen only after payment succeeds. Scheduled orders also appeared at once. | Cooks prepare unpaid or far-future orders; the KDS fills with tomorrow's catering | `held` status with `hold_reason` (`awaiting_payment`, `scheduled`) and `release_at`; a release job; release on payment (ADR-026) | DATABASE §7.4; hardware doc §7.2 |
| F-11 | Medium | No undo for an accidental "ready" tap | The customer gets a false "ready" email; staff cannot correct the board | `ready → preparing` within 5 minutes; the "ready" email is delayed 60 s and withdrawn on undo | DATABASE §7.4, §12 |
| F-12 | Medium | No policy for changing an order after placement | Staff cancel and re-create orders (losing history), or developers mutate snapshots | No amendments in v1; **add-on orders** linked by `related_order_id`; per-group cancellation; item refunds (ADR-034, Q-19) | DATABASE §7.8 |
| F-13 | Medium | Order-level discounts and tax were not allocated to divisions or lines. Tax rounding per group versus per line was ambiguous. | Wrong division revenue and refunds for mixed orders with coupons; line taxes not summing to totals | Largest-remainder allocation of discounts; tax per (group, tax category) allocated back to lines (ADR-032) | DATABASE §7.6 |
| F-14 | Medium | Refunds held only an amount | Cannot refund the Store item of a mixed order with correct division revenue and restocking | `refund_items` with quantity, amount and restock | DATABASE §8 |
| F-15 | Medium | Quantities were integers only | Weighed Store goods (meat, fish, produce per lb) impossible without reshaping `order_items` | `numeric(12,3)` quantities, `sold_by`, `unit_of_measure`, `quantity_step` (ADR-035) | DATABASE §4, §7 |
| F-16 | Medium | Preparation stations were a free-text field with no table | Per-station tickets and screens impossible without reshaping | `prep_stations` per outlet; `order_items.prep_station_id` snapshot | DATABASE §3, §5, §7 |
| F-17 | Low | Integrations had no idempotency key of their own | Duplicate partner orders on webhook retries | `UNIQUE(external_source, external_reference)` | DATABASE §7.2 |
| F-18 | Medium | `api.quote_cart` could be called by anyone for channel `pos` | POS-only availability and pricing visible to the public; rate limits bypassed | `pos`/`phone` quotes require staff with `pos.order.create` | DATABASE §13 |
| F-19 | Low | Unpaid POS orders had no follow-up view | Revenue leakage | POS "Unpaid" list (FR-P-21) | FR |

### 4.3 Database and authorization weaknesses

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-20 | High | RLS used `has_permission(key, row.division_id)`. A function taking a column of the row cannot be hoisted into a once-per-statement init plan. | The function runs for every row; order lists and the KDS slow down as data grows | Set-based `private.my_outlets(permission)` returning `uuid[]`, used as `= any((select …))` (ADR-036) | DATABASE §14 |
| F-21 | Medium | Staff could read whole `orders` rows "having ≥1 group in their division", including totals covering other divisions | Cross-division financial exposure; contradicts business rule 9 | Base `orders` readable only by whole-transaction viewers. Division staff use `api.division_orders` (allocated amounts only). The whole-transaction visibility rule is defined. (ADR-036) | DATABASE §13–14; SECURITY §5 |
| F-22 | High | Availability and inventory location lived on the division offering, and settings and hours on the division | A second location needs reshaping of core tables | `division_locations` (outlets) with `offering_locations` for listing, availability and stock; outlet settings and hours (ADR-024) | DATABASE §3–4 |
| F-23 | Medium | Optimistic concurrency compared only the previous status | With undo, a stale client can match a status that reappeared (ready → preparing → ready) and act on newer work | `fulfillment_groups.version` and `expected_version` | DATABASE §7.4 |
| F-24 | Low | Payment allocation to divisions was undefined | Division settlement reports guess | Rule: full payments map to group totals; `payment_allocations` with split tender (Phase 6) | DATABASE §7.6, §8 |
| F-25 | Low | Deletion semantics for auth users were unclear | A deleted auth user could break referential integrity | Staff are never deleted (`RESTRICT`). Customers are anonymised, then `auth_user_id` is set to NULL. | DATABASE §6 |
| F-26 | Medium | A project-wide Supabase session time-box would log customers out on the cashier schedule. The POS idle lock had no enforcement point. | Either customers are logged out too often, or the staff cap is unenforced | Staff session age is checked in SQL (`staff_session_is_fresh`) and in the app; the idle lock is app-level; customer sessions are unaffected | DATABASE §14; SECURITY §8 |
| F-27 | Medium | `orders.view.all` was a division permission with cross-division meaning | Ambiguous grants | Location-wide permissions evaluated by `my_locations()` from assignments with no division scope | SECURITY §3, §5 |

### 4.4 Unified architecture and the multi-channel KDS

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-28 | High | No document stated that the Kitchen queue is channel-agnostic, or that the KDS can never create records | Channel-specific queues, or a KDS that "imports" orders and creates duplicates | Explicit model and invariants in DATABASE §7.1; KDS boundaries in ADR-028 and hardware doc §7.1 | DATABASE §7.1; hardware doc |
| F-29 | High | Realtime topics and authorization were unspecified. Devices had no way to authenticate to Realtime. | Possible data leaks over broadcast; devices relying on staff logins | Data-free signals only; private RLS-authorized topics for staff; per-device secret topics; snapshot refetch (ADR-038) | DATABASE §14.1; hardware doc §4, §7.4 |
| F-30 | Medium | The POS could not show the live status of each group | Cashiers cannot tell customers where their food is | Location topic and `api.order_detail` with group statuses (FR-P-12) | FR; DATABASE §13 |
| F-31 | Medium | KDS behaviour on disconnection, duplicate events and concurrent screens was unspecified | Ghost or duplicate tickets; lost actions after reconnect | Snapshot replacement keyed by group id; actions disabled offline; `MAKOLA_STALE` handling | Hardware doc §7.4–7.6 |

### 4.5 Hardware and printing

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-32 | High | No architecture existed for unattended printing, peripherals, device registration, health or revocation | The requirement is unmet; teams improvise browser printing | Local Bridge design (ADR-029, proposed), device identity (ADR-027), print jobs as cloud records (ADR-030) | Hardware doc |
| F-33 | High | No defined behaviour during internet outages; the risk of implying offline operation | Staff surprised during an outage; false promises | Outage policy and manual fallback (ADR-039); LTE failover question (Q-20) | Hardware doc §1, §9.3 |
| F-34 | High | Print jobs created "after" orders (outside the transaction) would be lost or duplicated on crashes | Missing or double tickets | Jobs created inside the order or transition transaction, with unique dedupe keys (ADR-030) | DATABASE §11; hardware doc §8 |
| F-35 | Medium | POS orders did not record which terminal submitted them | Receipts cannot go to the right counter printer; POS usable from any internet device | POS terminals registered as devices (ADR-031, proposed) | DATABASE §7.2; SECURITY §8 |
| F-36 | Medium | Print ambiguity (a crash between sending bytes and confirming) was unaddressed | Silent duplicates or silent losses | Lease protocol, local journal and `unknown` status needing a person (hardware doc §8.3) | Hardware doc |

### 4.6 Multi-domain deployment and sessions

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-37 | High | The Kitchen staff dashboard (`kitchen./admin`) shared an origin with the public customer storefront. With customer single sign-on now required (owner decision 1), customer and staff sessions would also have coexisted on that host. | An XSS bug in the large public storefront could act on staff sessions; cookie confusion between customer and staff accounts | A dedicated staff host `admin.makolamarketplace.com` for every back-office surface and the KDS (ADR-042). Customer and staff cookies have different names and scopes (ADR-040). | DOMAIN; ARCHITECTURE; SECURITY §7 |
| F-38 | Low | KDS route, device cookie scope and pairing entry point were undefined | Implementation guesswork | `admin./kds`, device cookie `Path=/kds`, pairing at `admin./kds/pair` and by bridge CLI | Hardware doc §5; DOMAIN |
| F-39 | Low | The bridge's network requirements were undocumented | Firewall surprises at installation | Outbound 443 to the Supabase project only; no inbound ports | Hardware doc §4.4; DOMAIN |
| F-40 | Low | `POS_DEVICE_TOKEN_SECRET` was unnecessary: high-entropy tokens are stored as hashes | A pointless secret to manage | Removed | DOMAIN §4 |

### 4.7 Scalability and multi-location

| ID | Sev | Finding | Consequence if left | Correction | Applied in |
|---|---|---|---|---|---|
| F-41 | Medium | Staff role assignments had no location scope | A manager at one site would control another | `staff_role_assignments.location_id` (NULL = all) | DATABASE §6 |
| F-42 | Low | Single business or multi-tenant was ambiguous | Over-engineering pressure (tenant ids everywhere) or later surprise | An explicit single-business scope (ADR-037) | DECISIONS |
| F-43 | Low | KDS and order list queries lacked supporting indexes for the new scopes | Slow boards at volume | `(division_location_id, status, release_at)` and related indexes | DATABASE §15 |

## 5. Owner decisions received during the review (2026-12-19)

| # | Owner decision | Effect |
|---|---|---|
| 1 | "Same sign-in for Store and Kitchen for customers. Staff and admin accounts separate, with a secure design." | **ADR-040** (supersedes ADR-004): one customer account and one customer session shared by the customer sites. The cookie is HttpOnly, on the parent domain and read only by the server. Staff accounts are separate auth users (username sign-in, `account_type = staff`, never usable on customer sites and the reverse), on staff-only hosts with host-only HttpOnly cookies. **ADR-042**: staff back office moves to `admin.` (F-37). |
| 2 | "Yes, it should use username and password." | **ADR-013 accepted:** POS v1 staff sign-in with username + password, idle lock, session cap. ADR-031 (registered POS terminals) remains a separate proposal. |
| 3 | "The Kitchen customer site should use the old style, and the sidebar should have what shows at the running reference for customers (the account profile)." | **ADR-041** (supersedes ADR-017): the Kitchen storefront reproduces the reference storefront's rendered style (brand red `#b11111`, Figtree, rail, account panel), with accessibility fixes that do not change the look. The specification is in [UI_UX_DESIGN_SYSTEM.md §5](UI_UX_DESIGN_SYSTEM.md#5-kitchen-customer-storefront-kitchen--reference-storefront-style-adr-041). Favourites move into K1 (FR-C-44); Rewards stays hidden until a programme is defined (Q-23). |
| 4 | "Do all" (ADR-018 landing details); "don't worry about content and product card labelling"; "copy test.MOV into this project for the video to load". | **ADR-018 accepted.** The video is copied byte-for-byte to `apps/web/public/landing/test.mov` (moved to `apps/web/public/media/landing/` at M1.6) (lowercase, so the path the page requests exists on case-sensitive hosting). Content and card labels are reproduced as they are. The file is HEVC-encoded, which Firefox and some Chrome installations cannot play, so the H.264 MP4/WebM transcode in ADR-018 remains required at M1.6. |

## 6. New and changed decisions

**New:**
- ADR-024 multi-location readiness (outlets)
- ADR-025 order identification
- ADR-026 held groups and release time
- ADR-027 device identity
- ADR-028 Kitchen Display System
- ADR-029 Makola Local Bridge (**proposed**)
- ADR-030 transactional, transport-agnostic print jobs
- ADR-031 POS terminals as registered devices (**proposed**)
- ADR-032 discount, tax and payment allocation
- ADR-033 operating status versus channel enablement
- ADR-034 no amendments; add-on orders
- ADR-035 decimal quantities and units
- ADR-036 set-based RLS and division projections
- ADR-037 single-business scope
- ADR-038 realtime model
- ADR-039 internet outage policy
- ADR-040 customer single sign-on and separate staff accounts
- ADR-041 Kitchen storefront in the reference storefront style
- ADR-042 dedicated staff host

**Changed:**
- 004 superseded by 040.
- 013 accepted; amended by 027 and 031.
- 017 superseded by 041.
- 018 accepted.
- 002, 003, 011, 012, 016 and 020 amended. Each gets a status note pointing to the amending ADR.

See [DECISIONS.md](DECISIONS.md).

## 7. Unresolved questions (owner)

| ID | Question | Default until answered |
|---|---|---|
| Q-15 | Printer makes and models, connections; which PC hosts the bridge | Ethernet ESC/POS printers; a dedicated mini PC |
| Q-16 | Is printing required at the Kitchen launch? | No: KDS at K1, printing in Phase 3b, with PrintNode as a stopgap if needed |
| Q-17 | KDS hardware and number of screens or stations | One landscape tablet or TV at the pass, one station |
| Q-18 | Print triggers | Kitchen ticket on accept; receipt on payment; no pickup slip |
| Q-19 | Confirm the add-on-order policy (no amendments) | As ADR-034 |
| Q-20 | Internet failover (LTE) at the location | Recommended, not assumed |
| Q-21 | Is a second location planned, and when? | Designed for, not built |
| Q-22 | Must payment be recorded before a pickup order is handed over? | Yes |
| Q-23 | Rewards programme in the customer account: wanted, and with what rules? | Hidden until defined |
| Q-24 | Approve ADR-029 (Local Bridge) and ADR-031 (registered POS terminals) | Proceed with design only; no bridge code |
| Q-25 | Confirm the storefront brand red: `#b11111` (as rendered at the reference) | `#b11111` |

## 8. Residual risks introduced or highlighted

R-22 to R-30 in [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md#2-architectural-risks):
- cloud dependency during outages;
- ambiguous print outcomes;
- USB status limits;
- code signing and updates;
- KDS browser constraints;
- device token theft;
- reliability of the PC hosting the bridge;
- hardware procurement delaying K1;
- dev parity for parent-domain cookies on `*.localhost`.

## 9. Documents changed

| Document | Change |
|---|---|
| DATABASE_DESIGN.md | Rewritten as version 2 (outlets, order identification, holds, stations, quantities, allocation, refunds, devices, KDS, printing, RLS, realtime) |
| LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md | New |
| ARCHITECTURE_REVIEW.md | New (this document) |
| DECISIONS.md | ADR-024 to ADR-042; status notes on amended and superseded ADRs |
| ARCHITECTURE.md | Admin host, KDS, bridge, realtime model, background jobs, repository layout |
| SECURITY_AND_PERMISSIONS.md | Customer and staff account separation, cookies, device authentication, new permissions, order visibility, session caps |
| FUNCTIONAL_REQUIREMENTS.md | FR-K (KDS), FR-HW (hardware), updated POS and storefront requirements, workflows |
| UI_UX_DESIGN_SYSTEM.md | Reference storefront specification, KDS design, admin host |
| DOMAIN_AND_ENVIRONMENT_SETUP.md | `admin.` host, cookies, KDS and bridge network notes, environment variables |
| IMPLEMENTATION_ROADMAP.md | Device framework and KDS (Phase 2), print core, spike and bridge (Phase 3/3b), gates G-9 and G-10 |
| KNOWN_ISSUES_AND_RISKS.md | Q-15 to Q-25, R-22 to R-30; answered questions marked |
| PROJECT_MASTER.md, README.md, CLAUDE.md | Document map, apps, walkthrough, rules |
