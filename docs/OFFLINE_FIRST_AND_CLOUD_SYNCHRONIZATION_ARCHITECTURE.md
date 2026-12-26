# Offline-First Architecture, Local Operations and Cloud Synchronization

> Status: **Approved by the owner on 2026-12-20** (ADR-044 to ADR-046). **Built in software from 2026-12-25 (owner: "begin phase L", ADR-133), which simplifies the design: see §0.1 "As built".** Still open: the hardware checks of L1 on the mini PC and the pilot at the shop (L6). Until L6 passes, ADR-039 remains in force: the platform is cloud-dependent, uses a manual fallback during outages, and **no offline operation is claimed** anywhere in the product.
>
> Related: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), [DOMAIN_AND_ENVIRONMENT_SETUP.md](DOMAIN_AND_ENVIRONMENT_SETUP.md), [BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md](BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md) (ADR-039, ADR-044 to ADR-046).

---

## 0.1 As built (ADR-133, 2026-12-25)

The rest of this document is the approved proposal. What was built keeps its goals and differs as follows:

| Proposal | As built |
|---|---|
| Requests from non-owners (§5.5) | Not built. What a site may not change, it changes in the online Admin. |
| Fulfillment groups handed over one by one when the site acknowledges (§5.3) | The **whole online order** goes to the site at commit, when its location's site is `active`. Card payments stay the cloud's and go down read-only. |
| Allocations of stock to the cloud (§9.3) | Not built. Online ordering at a site's location **pauses after 2 minutes without contact**, and an oversell is flagged for review. The site counts stock from the movement ledger, which includes the cloud's movements at its stock rooms. |
| Realtime wake-ups plus a 60-second pull (§8.4) | A round every **5 seconds** (upload, pull, staff accounts), with backoff from 2 s to 5 min when the cloud cannot be reached. |
| Snapshot API for the first sync (§7.3) | `sync.seed_site` writes everything the site needs into its change log. `makola-sync init` empties a fresh database, pulls, copies the staff accounts and makes it the site. |
| Host: 8+ cores, 32 GB RAM, two mirrored NVMe drives (§3.2) | An x86-64 mini PC with **16 GB RAM and one 512 GB SSD**, full-disk encryption, wired Ethernet, on a UPS, running Ubuntu Server LTS, plus **one spare of the same model** on the shelf. Without a standby or a local Supabase Storage, one disk and 16 GB are enough; the spare and the backups cover a failed disk |
| Warm standby, pgBackRest (§7.1, §7.4) | A **spare unit**, an hourly `age`-encrypted `pg_dump`, and a resync from the cloud ([infra/site/README.md](../infra/site/README.md)). |
| Mutual TLS for the site (§13.2) | HTTPS plus the `site_server` device token. The server never holds the cloud's secret key. |
| Cloud Sites page | A **Shop server** section on Admin → Devices: set up (pairing code), status, contact, lag, problems, Go live / Stop. On the server itself the same section shows its own sync and "Send again". |
| Sync indicators (§8.7) | A light in the Admin and till top bars on a shop server: Synced, Catching up, Sync needs a look, No internet. |

The engine:
- **Up:** a trigger writes `sync.outbox` in the same transaction. The agent sends events in order to `api.sync_ingest`, which answers *applied*, *duplicate*, *deferred* (FK not there yet: stop and resend) or *rejected* (kept in `sync.failures`, sent again with `api.site_retry_uploads`).
- **Down:** a trigger logs every needed cloud row in `sync.change_log` per site. Positions are given at pull time, so a late commit is never skipped. The site applies rows as the database owner with triggers off, then runs `sync.after_apply`.
- **Code:** migrations 0140–0146, `apps/sync`, `infra/site`, `scripts/site-dev.mjs`, `scripts/site-dev-soak.mjs`.
- **Tests:** pgTAP `73_sync_engine`; the soak G-11 passed on 2026-12-25.

A site works only for its own location: staff permissions narrow to it, and it takes no order for another location (0146).

Known limits are listed in ADR-133 and KNOWN_ISSUES (R-139 to R-146).

## 0. Summary for the decision

**The question.** Should Makola's internal operations keep running without the internet? These operations are the POS, the Kitchen display, printing, inventory, receiving, procurement and assets.

**The recommendation.**
- Adopt a **hybrid architecture**. A **Makola Local Operations Server** (LOS) at each location is the system of record for what happens at that location. The cloud (Supabase and Vercel) stays the system of record for customers, online ordering, the catalogue, staff identity and consolidated reporting.
- Staff apps at the location **always** use the LOS, online or offline. There is one code path and no "offline mode" to switch into.
- A **synchronization engine** moves records between the two. It uses a durable outbox and idempotent, acknowledged delivery.
- **Every record has exactly one owner that may change it** (single-writer). Anyone else sends a request to the owner. This removes most conflicts by construction, instead of resolving them after the fact.

**What it costs, honestly.**
- The hybrid **does not save money** at Makola's scale. Supabase usage for one or two locations stays well inside the Pro plan's included quotas either way (§12). The cloud bill is essentially the fixed plan fee.
- The hybrid adds hardware and backups, about $1,300–2,700 one-time.
- It adds ongoing maintenance, about $170–650 a month, mostly labour.
- It adds roughly 10–14 weeks of engineering.
- What it buys is **business continuity**: the counter, kitchen and stock room keep working through internet and cloud outages.

**What it changes.**
- The failure that stops the business moves from "the internet or the cloud is down" to "the server in the back office is down".
- The LOS therefore needs a UPS, tested backups and, recommended, a standby unit (§7.4).
- If outages are rare and short, an LTE/5G failover router plus the manual fallback (ADR-039, about $300 plus $20–50 a month) delivers most of the continuity for a fraction of the cost and risk.

**Decisions requested from the owner** (also listed as Q-26 to Q-33 in [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md)):
1. ~~Approve the hybrid architecture (ADR-044), or keep cloud-only with LTE failover (ADR-039).~~ **Approved 2026-12-20.**
2. ~~If hybrid: build it before or after the Kitchen launch (K1)?~~ **After K1 (2026-12-20)**, with the cheap "sync-ready" schema changes made **before** K1 (§14).
3. A standby server from day one (recommended) or a single server plus a restore procedure.
4. Who maintains the server: monitoring, updates, on-site hands.
5. The card terminal and whether its own offline mode will be used (§6.3).
6. The longest outage the business must survive with full function. Design target: 72 hours.
7. A separate domain for location hostnames (§10.2).
8. The business operations brief (procurement, assets, maintenance). It is referenced but has not been provided (§5.6).

---

## 1. Requirements and how this design meets them

| Requirement (owner brief) | How it is met | Section |
|---|---|---|
| Essential internal operations work without the internet | Staff apps run against the LOS on the location network; the internet is needed only for synchronization | §3, §6 |
| Not a single browser workstation as the local database | A dedicated server with Postgres; browsers and tablets keep no authoritative data | §3.2 |
| Local transactions committed locally before reporting success | Every action commits to the LOS database in one transaction, including its outbox event | §8.2 |
| Never report "synchronized" before it is | Per-record sync state shown in the UI ("Saved at Bellfort · not yet synced") | §8.7 |
| Clear data ownership; no two independently editable copies | Single-writer ownership per record; requests to the owner, never writes | §5 |
| Durable, idempotent, acknowledged sync with conflict handling and audit | Transactional outbox, inbox with event-id keys, per-event acknowledgements, failure queue, sync audit | §8 |
| Inventory never synced by quantity overwrite | Only append-only movements replicate; levels are derived by the owner | §9 |
| Prevent double selling | Local stock is exact for local sales; online sales draw on an allocation granted by the location | §9.3 |
| No public exposure of the local server | Outbound-only connections; local DNS and certificates; LAN-restricted firewall | §10 |
| Local printing without the internet | The Local Bridge talks to the LOS, not to the cloud | §11 |
| Do not weaken security | Site identity, ownership guards, encryption at rest, offline revocation rules | §13 |
| Backups for both environments; sync is not a backup | Continuous local WAL archiving plus encrypted off-site copies, cloud backups, restore drills, post-restore resync | §7 |
| Cost comparison | Cloud-only versus hybrid, with hardware, hosting, maintenance and backups | §12 |

---

## 2. Options evaluated

| # | Option | Continuity during an outage | Integrity risk | Cost and effort | Verdict |
|---|---|---|---|---|---|
| A | **Cloud-only + LTE/5G failover + manual fallback** (ADR-039) | Survives local ISP failures (most outages). Not cloud outages or failover failure; paper fallback then | Lowest: one database | Lowest: ~$300 + $20–50/month; no engineering | **Minimum baseline in every option.** Sufficient if outages are rare |
| B | **Hybrid: Local Operations Server + event synchronization** | Survives ISP and cloud outages for every internal operation; online ordering for the location pauses automatically | Medium: two databases, controlled by single-writer ownership and idempotent events | Highest: hardware, maintenance, 10–14 weeks of engineering | **Recommended if continuity is a hard requirement** (the owner's brief says it is) |
| C | Per-device offline replicas (browser or tablet databases synced to the cloud, e.g. PowerSync, ElectricSQL, Zero) | Each device keeps working alone, but **devices cannot see each other** offline: a POS sale would not reach the KDS without the internet | High: every device is a writer; conflicts multiply | Medium | **Rejected.** It makes workstations authoritative, which the brief forbids. It solves "device offline", not "location offline" |
| D | Bidirectional database replication between local Postgres and Supabase (logical replication, pglogical) | As B | **High:** row-level replication has no business-level conflict handling. Postgres logical replication stops on a conflicting row. A replication slot retains WAL on the cloud while the location is offline | Medium; fragile operations | **Rejected** for two-way use. A one-way subscription for the download path is noted as an alternative (§8.5) |
| E | Local-only system, with the cloud used only for the customer website | Full | Medium | Medium | **Rejected.** Online orders, remote management and multi-location reporting need the cloud |

Option A is part of the recommendation, not an alternative to it. The LTE failover keeps synchronization flowing and online ordering open through most ISP failures, so the LOS rarely has to work alone.

---

## 3. Target architecture

### 3.1 Overview

```mermaid
flowchart TB
  subgraph Cloud["Cloud (system of record for customers, online orders, catalogue, identity, reporting)"]
    WEB["Next.js on Vercel<br/>makolamarketplace.com · kitchen. · store.<br/>admin. (remote management)"]
    SB[("Supabase<br/>Postgres · Auth · Realtime · Storage")]
    ING["Sync API<br/>api.sync_ingest · api.sync_pull · api.sync_ack"]
    WEB --> SB
    ING --> SB
  end

  subgraph Site["Location: Makola Bellfort (system of record for what happens here)"]
    subgraph LOS["Makola Local Operations Server (Linux mini PC, UPS)"]
      LWEB["Same Next.js app, site build<br/>pos.bellfort.&lt;ops-domain&gt; · admin.bellfort.&lt;ops-domain&gt;"]
      LSB[("Local Supabase services<br/>Postgres 17 · PostgREST · Auth · Realtime")]
      SYNC["Sync agent<br/>outbox → cloud · cloud changes → local"]
      BR["Makola Local Bridge<br/>printers · drawer"]
      BK["Backup agent<br/>WAL archive · encrypted off-site copies"]
      DNS["Local DNS + TLS certificates"]
    end
    POS["POS tablets"]
    KDS["KDS screens"]
    OPS["Back-office PCs<br/>receiving · stock · assets"]
    PR["Printers · cash drawer"]
  end

  POS & KDS & OPS -- "HTTPS on the LAN" --> LWEB
  LWEB --> LSB
  SYNC -- "HTTPS, outbound only" --> ING
  SYNC -. "WSS wake-up signal (data-free)" .-> SB
  BR --> LSB
  BR --> PR
  BK -- "encrypted, outbound" --> OFF[("Off-site object storage")]
```

**Every connection between the location and the cloud starts at the location** (port 443, outbound). The LOS accepts connections only from the location's staff network. Nothing at the location is reachable from the internet.

### 3.2 Components of the Local Operations Server

| Component | Technology (recommended, confirmed by spike L1) | Responsibility |
|---|---|---|
| Host | **As built (ADR-133):** x86-64 mini PC, 16 GB RAM, one 512 GB SSD, wired Ethernet; Ubuntu Server LTS; full-disk encryption; on a UPS; a spare unit on the shelf. (Proposed: 8+ cores, 32 GB RAM, two mirrored NVMe drives) | Runs everything below as containers with restart policies |
| Local database and API | **Self-hosted Supabase core services** (official Docker Compose): Postgres 17, PostgREST, Auth (GoTrue), Realtime, Kong. Storage, Studio, Edge Runtime and analytics are left out | Runs **the same migrations** as the cloud, so the order core, RLS, `api.*` functions and permission helpers are one codebase. Fallback if the spike fails: plain Postgres with small compatibility shims for `auth.*` and `realtime.send` |
| Site web app | The same `apps/web`, built with `MAKOLA_DEPLOYMENT=site` (Next.js standalone server) | Serves the staff hosts (`pos.`, `admin.`) for this location on the LAN |
| Sync agent | New `apps/sync` (Node.js LTS + TypeScript service) | Uploads the outbox, pulls cloud changes, applies them, reports status (§8) |
| Local Bridge | `apps/bridge` (ADR-029), pointed at the LOS instead of the cloud | Printers and the cash drawer; unchanged claim, report and lease protocol (§11) |
| Backup agent | pgBackRest (or WAL-G) | Continuous WAL archiving, daily full backups, encrypted off-site copies (§7) |
| Local DNS and certificates | dnsmasq (or the router's DNS) plus an ACME client using the DNS-01 challenge | Resolves location hostnames to the LOS; keeps publicly trusted certificates that work offline (§10.2) |
| Health and update agent | systemd timers + a small status service | Heartbeat to the cloud, local health page, pull-based signed updates |

**Why self-hosted Supabase rather than plain Postgres.**
- The order core, RLS policies, permission helpers and realtime signalling already exist as Supabase-flavoured SQL. They use `auth.uid()`, `auth.jwt()`, `realtime.send` and the `realtime.messages` policies.
- Running the same stack locally means one schema, one set of `api.*` functions and one test suite (pgTAP runs against both).
- The cost is about 6–8 containers and roughly 8 GB of RAM in use, which the recommended host covers with room to spare.
- Spike L1 (§14) verifies that the stack starts unattended, survives power loss, and that the migrations apply unchanged.

### 3.3 Principles

1. **Single writer per record.** Every row has exactly one owner, cloud or a named site, that may change it. Everyone else sends a request to the owner (§5).
2. **Local first, always.** Staff apps at a location always read and write the LOS. Being offline is not a mode; it only delays synchronization.
3. **Facts are not rejected for business reasons.** A sale, payment, receipt or stock count committed at the location happened. The cloud records it and **flags** anything questionable (a stale price, revoked permissions, an oversell). It never deletes or refuses it. Only structurally invalid or unauthenticated events are rejected, and those go to a visible failure queue (§8.6).
4. **Events, not row copies.** Synchronization carries versioned business events or immutable record snapshots with unique ids, so re-delivery is harmless.
5. **No quantity overwrites.** Stock levels never cross the wire; movements do (§9).
6. **Honest status.** The UI distinguishes "saved at the location" from "synced to the cloud", and shows how old the synchronized data is.
7. **The cloud remains the hub for anything customer-facing or cross-location.**

---

## 4. Application placement

| Application | Served from | Data path | Offline behaviour at the location |
|---|---|---|---|
| Main landing (`makolamarketplace.com`) | Cloud (Vercel) | Static, plus optional hours read | Unaffected by a location outage. Customers on mobile data still see it |
| Kitchen storefront (`kitchen.`) | Cloud | Cloud database | Customers can browse. **Ordering for a location pauses automatically** while that location is disconnected (§6.4) |
| Store storefront (`store.`) | Cloud | Cloud database | As the Kitchen storefront |
| Unified POS | **LOS**: `pos.<site>.<ops-domain>` | Local database | Full function for cash and locally cached data (§6) |
| Operations (back office at the location: KDS, orders, inventory, receiving, procurement, assets, devices) | **LOS**: `admin.<site>.<ops-domain>` | Local database | Full function for location-owned records; cloud-owned settings read-only (§5) |
| Remote management (`admin.makolamarketplace.com`) | Cloud | Cloud database | Catalogue, prices, staff, roles, cross-location reports. Changes reach the location when it reconnects. Edits to location-owned records are sent as **requests** and show "pending at Bellfort" until applied |
| Kitchen KDS | **LOS**: `admin.<site>.<ops-domain>/kds` | Local database + local Realtime | Full function for POS orders and for online orders already delivered to the location |
| Makola Local Bridge | **LOS** host | Local database | Printing continues for every locally created or already-delivered order |

"Operations" in the owner's brief is read as the location-facing part of the back office. The business-operations brief that would define its modules has not been provided (§5.6). Each staff host keeps the rules of ADR-040 and ADR-042: staff-only, host-only HttpOnly sessions, and no customer surfaces.

**One codebase, two deployments.** `apps/web` reads `MAKOLA_DEPLOYMENT` (`cloud` | `site`). In the app registry (`@makola/config`), each app declares where it may run. Customer apps are cloud-only. `pos` is site-only once the location is migrated. `admin` runs in both deployments but exposes different modules (the ownership matrix in §5 decides which). `getAppUrl()` remains the only way to build a hostname (§10.2).

---

## 5. Data ownership

### 5.1 Ownership classes

| Class | Who may change it | Replicated | Examples |
|---|---|---|---|
| **C — Cloud-owned** | Only the cloud | Down to each site that needs it, read-only there | Catalogue (products, variants, offerings, listings, prices, tax categories and rates, categories, modifiers), business structure, staff accounts, roles, assignments and permissions, platform settings, customer accounts, print-route configuration templates |
| **S — Site-owned** | Only the owning site's LOS | Up to the cloud, read-only there | POS orders, fulfillment state of groups handled at the site, counter payments, inventory movements of the site's stock locations, goods receipts, stock counts and adjustments, transfers out and in, site devices, print jobs, register sessions and cash movements, procurement, asset and maintenance records raised at the site, local audit log |
| **H — Handed over** | The cloud until handover, then the site | Down when created, then up | Online orders: the cloud owns the order header, customer and online payments **for their whole life**. Each fulfillment group for the site's outlets is **handed over** when the site acknowledges it. From then on its status is site-owned (§5.3) |
| **L — Local only** | The LOS | Never | Device runtime state, bridge journal, sessions, caches, logs (except security events) |
| **X — Cloud only** | The cloud | Never | Customer auth sessions, carts, online payment intents and webhooks, notification outbox, marketing pages |

A row's class comes from its table **and** its origin. A row created at the site carries `owner_site_id = <site>`; a cloud-created row carries `owner_site_id = null`. Each table's ownership rule is declared once in `sync.ownership_rules`. A guard trigger (`private.assert_owner()`) rejects any change made in a deployment that does not own the row. The only exception is the sync agent's own apply role, which writes replicated rows.

### 5.2 Ownership matrix (detail)

| Data | Owner | Down to site | Up to cloud | Who may request a change | Notes |
|---|---|---|---|---|---|
| Products, variants, offerings, listings, prices, tax | Cloud | Yes (the site's outlets only) | — | Managers at the cloud admin | Read-only at the site. Price changes made during an outage apply on reconnect. Every site order records the `catalogue_version` it was priced with |
| **Availability (86) per outlet** | Site | — | Yes | Cloud admin (request), site staff (direct) | Moved from `offering_locations.is_available` to the site-owned `outlet_availability` table (0046, ADR-076) |
| Opening hours, outlet settings | Cloud | Yes | — | Cloud admin | Emergency "pause online ordering" is a site-owned override, so staff can pause even while offline (it takes effect online once synced) |
| Staff accounts, roles, assignments | Cloud | Yes (staff assigned to the site, including password hashes and MFA factors, §13.3) | — | Cloud admin | Offline sign-in uses the replicated credentials. **Local suspension** is a site-owned fact that also travels up |
| Customers | Cloud | Cached subset (customers seen at the site in the last N months; name, phone, email) | Provisional customers created offline at the POS | Cloud | Provisional records are merged in the cloud by phone or email, and duplicates are flagged for review |
| POS orders (header, groups, items, modifiers, events) | Site | — | Yes (immutable snapshots plus status events) | — | Created by the **local** `api.place_order` (same function) |
| Counter payments (cash, external card) | Site | — | Yes | — | Card-present processor payments: §6.3 |
| Online orders: header, customer, online payments, refunds | Cloud | Yes, for the site's groups | — | Cloud | — |
| Online orders: fulfillment group status after handover | Site | — | Yes (status events) | Cloud (customer cancellation request, staff request) | Handover protocol in §5.3 |
| Inventory movements | Site (of the stock location) | — | Yes | Cloud (requests: e.g. a transfer instruction) | Levels never replicate (§9) |
| Online stock allocations | Grants: site. Reservations against them: cloud | Reservations (cloud-owned) | Grants (site-owned) | — | Two separate append-only record types, one per owner; no shared mutable row (§9.3) |
| Print jobs, printers, routes | Site | Route templates from the cloud | Job outcomes up (reporting only) | Cloud (templates) | ADR-030 unchanged inside the site |
| Devices (POS terminals, KDS, bridge) | Site | — | Yes (registry for visibility) | Cloud admin can request revocation | Pairing happens at the site (§10.3) |
| Procurement, receiving, assets, maintenance | Site when raised at the site | — | Yes | Cloud admin (request), e.g. approve a purchase order remotely | Business-wide master data (suppliers, asset categories): cloud-owned. Details pending the business operations brief (§5.6) |
| Audit log | Owner of each record | — | Yes | — | Site security events always go up |
| Reports | Cloud (consolidated), site (local live) | — | — | — | Cloud reports show the data age per site ("Bellfort synced 2 min ago") |

### 5.3 Handover of online orders

```mermaid
sequenceDiagram
  participant C as Customer (kitchen.)
  participant Cloud as Cloud order core
  participant Agent as Site sync agent
  participant LOS as LOS database
  participant KDS as KDS / Bridge

  C->>Cloud: api.place_order (online)
  Note over Cloud: order + groups created, owner = cloud;<br/>change log entry for site Bellfort; data-free signal
  Cloud-->>Agent: signal (wake-up)
  Agent->>Cloud: api.sync_pull(cursor)
  Cloud-->>Agent: order snapshot (groups for Bellfort outlets)
  Agent->>LOS: apply in one transaction: insert snapshot,<br/>route_print_jobs (dedupe_key), signal KDS,<br/>outbox: group_handover_ack
  LOS-->>KDS: local signal → refetch → ticket appears, ticket prints
  Agent->>Cloud: api.sync_ingest(group_handover_ack)
  Note over Cloud: group.owner_site_id = Bellfort;<br/>cloud-side transitions now refused (requests only)
  KDS->>LOS: accept → preparing → ready (local)
  LOS->>Agent: outbox: group_status_changed (v2, v3, v4)
  Agent->>Cloud: ingest → customer tracking and "ready" email update
```

- **Before handover** the cloud may still change the group, for example to cancel it at the customer's request. After handover the cloud sends a `cancel_requested` **request** event, and the site applies it under the normal state machine: allowed before `preparing`, a manager decision after.
- **If the site cannot be reached:** online ordering for the site's outlets pauses (§6.4). Orders accepted just before the disconnection are delivered when the site reconnects, and staff see an "arrived late" marker.
- **Applying a delivered order is idempotent.** It is keyed by the order id and the handover event id. Print jobs reuse ADR-030's `dedupe_key`, so a re-delivered order neither duplicates the ticket nor reprints it.

### 5.4 Identifiers and order numbers

- **Primary keys** are UUIDv7, generated where the record is created (site or cloud). They never collide and sort by creation time.
- **Order references** (ADR-025: `MK-261219-1042`). The daily counter per (location, business date) cannot be shared by two writers that may be disconnected. It is **partitioned by origin**:
  - site-created orders use 1001–4999 (the location's counter lives in the LOS);
  - cloud-created online orders use 5001–8999 (counter in the cloud).

  `order_ref` stays globally unique without coordination. Display numbers stay short (`1042-K`, `5017-K`), and kitchen staff can tell walk-in tickets from online tickets at a glance. This amends ADR-025 (ADR-045).

  *Built in 0046 (ADR-076):* on the rare day past 3,999 orders from one origin, numbers continue at 10001–49999 (site) and 50001–89999 (cloud); past 43,998 the order is refused. Until a location has its site (L5), every order is placed in the cloud and numbered from 5001.
- **Business date** is computed by the site for site records (location timezone, server clock with NTP). Each record keeps `occurred_at` (site clock) and `cloud_received_at` (cloud clock). The single-writer rule means clocks are never used to resolve conflicts, so clock skew affects reporting only.

### 5.5 Requests (commands) from non-owners

A non-owner never writes another owner's row. It writes a **request** row of its own: `sync.requests (id, target_owner, aggregate_type, aggregate_id, kind, payload, requested_by, status)`. The request replicates to the owner. The owner applies it under its own rules, or refuses with a reason. The outcome replicates back.

Examples:
- cloud → site: cancel an online group after handover; revoke a device; approve a purchase order; post an inventory transfer instruction;
- site → cloud: change a customer's phone number captured at the counter.

The UI shows requests as "pending at Bellfort" or "pending in the cloud" until they are applied.

### 5.6 Business operations data (procurement, assets, maintenance)

The owner's brief refers to `BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md` and to an Operations application. **No specification for these modules exists in this project yet.** That document has been created to hold the offline and ownership rules that will apply to them. Their functional design is open (Q-33).

The ownership classes are:
- **Records raised at a location are site-owned.** These are purchase requisitions, purchase orders raised there, goods receipts, stock counts, adjustments, transfers, asset records of assets kept there, asset transfers (paired out and in facts), maintenance requests and work orders.
- **Business-wide master data is cloud-owned.** This covers suppliers, asset categories, the chart of maintenance types and approval policies. A supplier created at the counter during an outage is a **provisional** record that the cloud confirms or merges.
- **Approvals given remotely are requests** to the owning site (§5.5).

---

## 6. Offline POS and Kitchen operations

### 6.1 What works with the internet down (LOS up)

| Function | Works offline | Data used |
|---|---|---|
| Catalogue, tiles, division badges, prices, modifiers | Yes | Last replicated catalogue (its age is shown on the POS if over 24 h) |
| Cart, division context (ADR-023), quote | Yes | Local `api.quote_cart`: same function |
| Customer search and selection | Yes, for cached customers | Cached subset (§5.2) |
| New customer at the counter | Yes, provisional | Merged in the cloud later |
| Order creation | Yes | Local `api.place_order`: same validation, pricing, allocation and tax |
| Cash payment, change, drawer | Yes | Local |
| External card terminal (standalone, amount keyed by the cashier) | Only if the terminal itself has connectivity (its own LTE) or supports offline mode (§6.3) | Recorded as `card_external` with the terminal reference |
| Receipts and kitchen tickets | Yes | Local print jobs, Local Bridge |
| KDS: board, accept/start/ready/undo/complete, recall | Yes | Local database + local Realtime |
| Unpaid list, history, reprints | Yes, for site orders and delivered online orders | Local |
| Availability (86) and pause online ordering | Yes (takes effect online after sync) | Site-owned |
| Inventory: receiving, counts, adjustments, transfers, waste | Yes | Site-owned ledger |
| Local reports (today's sales, cash-up, stock) | Yes | Local |

### 6.2 What does not work, and what staff see

| Function | Offline behaviour | Why |
|---|---|---|
| Online ordering for this location | Paused automatically; customers see "Ordering is temporarily unavailable at Bellfort" | The kitchen could not see new orders (§6.4) |
| Online card payments, refunds of online payments | Unavailable until reconnection; the POS shows "Online payment actions resume when connected" | They run through the payment provider and the cloud |
| Integrated card-present payments (Phase 6) | Only within the processor's offline mode, if approved (§6.3); otherwise unavailable | The processor must authorise |
| Customer account verification (sign-in, email confirmation, password reset) | Unavailable | Cloud auth |
| Loyalty and rewards balances, gift cards, coupons not cached | Unavailable (cached coupons only) | Cloud-owned balances would allow double spending |
| Catalogue and price edits, staff and role management | Only at the cloud admin (online) | Cloud-owned |
| Cross-location stock and reports | Shows last synced data, with its age | — |
| Emails to customers (confirmation, "ready") | Queued; sent after reconnection | Sent by the cloud outbox |

### 6.3 Payments

- **No offline card payment is promised.**
- Card-present payments are integrated in Phase 6 at the earliest, and run device ↔ processor ↔ cloud (LOCAL_HARDWARE §13.2).
- Some processors offer an offline mode on certain readers. Stripe Terminal, Adyen and PayPal Zettle each document one. It stores card payments on the reader and forwards them on reconnection. It comes with limits on the amount per transaction and in total, a deadline for reconnecting, and **declines discovered on reconnection are the merchant's loss**.
- Whether to enable it is a business-risk decision for the owner (Q-30). It applies only to the chosen processor and reader, and its current limits must be checked against that processor's documentation at the time.
- Until then the offline options are **cash**, and a **standalone terminal with its own LTE connection** whose result the cashier records as `card_external`.

### 6.4 Online orders while the location is disconnected

- The cloud tracks each site's connection: the time of the sync agent's last successful contact.
- When a site has not been in contact for **2 minutes** (configurable), the cloud treats the site's outlets as unavailable for **new online orders**. `private.order_options` and `price_cart` return `MAKOLA_OUTLET_UNAVAILABLE` and the storefront shows the paused message.
- Ordering resumes automatically when contact returns.
- The rule exists because a customer must never place an order that the kitchen cannot see.
- With LTE failover in place, such pauses should be rare and short.

### 6.5 When the LOS itself is down

- If the LOS is down, the location's staff apps are down.
- Mitigations, in order:
  1. the standby server takes over (§7.4, recommended);
  2. otherwise the manual fallback of ADR-039, which stays part of launch readiness (gate G-10), with re-entry on the LOS after recovery.
- Staff apps do **not** silently switch to the cloud. That would create a second writer for site-owned records, which this design exists to prevent.
- A deliberate, manager-confirmed "**cloud emergency mode**" (site ownership transferred to the cloud for the duration) is possible later. It is not part of this proposal.

---

## 7. Reliability, backups and disaster recovery

### 7.1 Backups

| Copy | What | Frequency and retention | Where |
|---|---|---|---|
| L1 | LOS Postgres: pgBackRest full + incremental, continuous WAL archive | Full weekly, incremental daily, WAL continuous; 14 days of point-in-time recovery | Second internal disk (the mirror is **not** a backup) or a small NAS on the LAN |
| L2 | Same repository, encrypted (AES-256, key held off-device and in the owner's password manager) | Pushed whenever online, catching up after outages; retention 14 daily, 8 weekly, 12 monthly | Off-site object storage (e.g. Backblaze B2 or S3) in a separate account |
| C1 | Supabase managed backups | Daily, as per plan (7 days on Pro); point-in-time recovery add-on optional (§12) | Supabase |
| C2 | Independent logical dump of the cloud database | Nightly, retained 30 days, encrypted | Off-site object storage, separate from Supabase |
| Config | LOS provisioning (infrastructure as code), certificates, site identity (encrypted) | On every change | Repository (secrets excluded) + the encrypted off-site store |

**Synchronization is not a backup.**
- The cloud's copy of site-owned records is a replica that helps recovery (§7.3).
- It does not include local-only data, and it would faithfully replicate a mistaken deletion if deletions were allowed. For this reason, site-owned business records are never hard-deleted; they are voided or reversed.

### 7.2 Restore testing

- **Monthly:** restore the latest L2 backup into a throwaway virtual machine. Verify row counts against the cloud's replicated counts, then run the pgTAP smoke suite.
- **Quarterly:** a full disaster-recovery drill on spare hardware (§7.4 procedure). It is timed, and the result is recorded.
- A restore drill within the last 30 days is a gate for every site software upgrade that includes migrations (G-12).

### 7.3 Synchronization after a restore

A restored LOS may be **behind** the cloud. Events uploaded after the backup point exist in the cloud but not locally. Before the LOS serves staff again, it runs **recovery mode**:

1. It refuses staff traffic. Staff see "Recovering"; the manual fallback is used.
2. It re-registers with the cloud (§13.2). The cloud returns the highest acknowledged outbox sequence and every site-owned event after the restored point.
3. It re-applies those events locally. They are idempotent by event id.
4. It advances local counters past every number the cloud has seen: the daily order counter, the outbox sequence, the movement sequence. Numbers are therefore never reused.
5. It reports any gap: events that were in the old LOS but neither uploaded nor in the backup. A gap is possible only if WAL archiving had also failed. Each gap is listed for manual re-entry.
6. It resumes.

### 7.4 Standby server and hardware replacement

**As built (ADR-133): no standby.** A failed server is replaced by the spare unit, restored from the latest hourly backup or resynced from the cloud ([infra/site/README.md §6](../infra/site/README.md#6-backups-and-recovery)). The proposal follows.

- **Recommended: a warm standby.**
  - A second identical mini PC runs Postgres streaming replication from the primary and the same container set (idle).
  - Failover is manual, through one documented command run by a manager or support. It promotes the standby and moves the LAN address (floating IP).
  - Target recovery time: **under 15 minutes**, losing no committed transaction (synchronous replication on the LAN).
  - Automatic failover is not proposed: a split-brain risk on a small LAN outweighs the minutes saved.
- **Without a standby:** replace the hardware from the provisioning scripts, restore from L1 or L2, and run recovery mode. Target recovery time: 2–4 hours, plus delivery of hardware. Keep a spare unit on the shelf.

### 7.5 Power and network

- A UPS covers the LOS, the router, the switch and the Wi-Fi access points: at least 20 minutes, with a USB shutdown signal for a clean stop.
- Printers and terminals can be on separate UPS units.
- The LTE/5G failover router (Q-20) remains recommended. It keeps synchronization, online ordering and remote management running through most ISP outages.

---

## 8. Synchronization engine (ADR-045)

### 8.1 Protocol overview

```mermaid
flowchart LR
  subgraph Site
    TX["Business transaction<br/>(place_order, receive_goods, …)"] --> OB[("sync.outbox<br/>same transaction")]
    OB --> UP["Uploader<br/>ordered batches"]
    DOWNA["Applier"] --> LDB[("site tables")]
    DOWNA --> CUR[("sync.cursor<br/>same transaction")]
  end
  subgraph Cloud
    UP -- "api.sync_ingest(batch)" --> IN[("sync.inbox<br/>event_id unique")]
    IN --> APPLY["Apply in one transaction<br/>+ flags + audit"]
    CL[("sync.change_log<br/>per-site sequence")] -- "api.sync_pull(cursor)" --> DOWNA
    APPLY --> ACK["per-event result"]
  end
  ACK -- "ack" --> UP
```

### 8.2 Outbox (site → cloud)

- Every site-owned change writes **exactly one event per aggregate change** into `sync.outbox` **in the same database transaction** as the change. It is written by the same `private.*` function that makes the change, never by application code afterwards. A committed change therefore always has its event, and a rolled-back change never does.
- Event: `event_id (UUIDv7)`, `site_id`, `seq bigint` (gap-free per site, from a locked counter), `aggregate_type`, `aggregate_id`, `aggregate_version`, `event_type`, `schema_version`, `occurred_at`, `actor`, `payload jsonb` (an immutable record snapshot or a status change), `payload_hash`.
- The outbox is append-only. Delivery state is kept separately in `sync.outbox_delivery (seq, attempts, last_attempt_at, acked_at, result, error)`. Rows are retained for 90 days after acknowledgement, then archived. They are never deleted before acknowledgement.

### 8.3 Upload, ingest and acknowledgement

- **Batches.** The uploader sends events in `seq` order, in batches of up to 200 events or 512 KB, over HTTPS to `api.sync_ingest`. The call is authenticated as the site (§13.2).
- **Ingest.** The cloud processes each event in order, in its own transaction:
  1. verify the site identity, that the event's location and outlets belong to the site, the schema version and the payload hash;
  2. insert into `sync.inbox (event_id primary key)` with `on conflict do nothing`. If the event was already applied, the result is `duplicate` (success);
  3. check `aggregate_version`. It must equal the last applied version + 1. A gap gives `deferred`, and the uploader resends from the gap;
  4. apply the event with the replication role: insert the snapshot, or apply the status change through the cloud's state-machine function in "replicated" mode (it validates the transition and does not re-price);
  5. add **review flags** where business rules disagree (§8.6). Flags never block a fact;
  6. write the sync audit record.
- **Acknowledgement.** The response carries one result per event: `applied`, `duplicate`, `deferred`, or `rejected` with a code. The uploader records them. `applied` and `duplicate` mark the event acknowledged.
- **Retries.** Exponential backoff from 2 s up to 5 min, with jitter, and indefinitely: an event is never dropped. Interrupted connections are harmless, because an event applied but not acknowledged returns `duplicate` on the retry.

### 8.4 Download (cloud → site)

- **Change log.** Cloud-owned changes relevant to a site are written to `sync.change_log (site_id, seq, entity, entity_id, version, op, payload)` by the same functions or triggers that make them, in the same transaction.
  - Catalogue edits produce entries for every site listing the offering.
  - Online orders produce entries for the site whose outlets they use.
  - Requests produce entries for their target site.
- **Pull.** The agent calls `api.sync_pull(cursor, limit)`. It applies each entry locally with the replication role and stores the new cursor **in the same local transaction**, so a crash can never skip or double-apply an entry.
  - Entries are upserts by id and version: an older version never overwrites a newer one.
  - Deletions of cloud-owned reference data are soft (`is_active = false`).
- **Wake-up.** The cloud sends a data-free signal on the site's secret topic (ADR-038). The agent also pulls every 60 s while idle, and immediately after every upload.
- **First sync.** A new site receives a paged snapshot of everything it needs, then switches to the change log at the snapshot's cursor.

### 8.5 Why an event API, not database replication

- **Logical replication from Supabase down to the LOS** was considered. Its subscriber connects outbound, so it does not break the no-inbound rule. It was not chosen because:
  - a replication slot would retain WAL in the cloud for the whole duration of a site outage;
  - the site would hold a powerful replication credential;
  - schema changes are not replicated;
  - it carries rows, not business meaning.

  It remains an option for the read-only download of large reference tables if the change log proves costly.
- **Two-way replication** is rejected (§2, option D).

### 8.6 Conflicts: detection and resolution

Single ownership removes write-write conflicts on the same row. The remaining kinds are business conflicts between facts, handled as follows:

| Scenario | Detection | Resolution |
|---|---|---|
| A sale at a price that changed in the cloud during the outage | Ingest compares the order's `catalogue_version` with the cloud's version history | Accepted. Flag `stale_price` for the report. The customer paid what the site showed |
| A sale of an item the cloud marked unavailable or archived during the outage | As above | Accepted, flagged |
| Staff permission revoked in the cloud, then used offline before the site learned of it | Ingest checks the actor's permissions at `occurred_at` against cloud history | Accepted, flagged `permission_revoked` and **alerted** to the owner (§13.4) |
| A tracked item oversold across online and site sales | Ledger goes below zero, or allocation consumption exceeds the grant | Accepted, flagged `oversell`. Staff resolve it by substitution, refund or adjustment (§9.4) |
| The cloud cancels an online group the site has already completed | The request arrives at the site after completion | The site refuses the request (`already_completed`); the cloud shows the refusal; a manager handles any refund |
| A customer edited in the cloud while a provisional duplicate was created at the POS | Cloud merge on phone or email | Merge proposal in a review queue; orders re-linked; nothing deleted |
| Two sites transfer stock between them, one side offline | Transfer id links the `transfer_out` and `transfer_in` facts | Stock stays "in transit" until both facts are present; mismatched quantities are flagged |
| An event from a software version the cloud no longer accepts | Schema version check | `rejected: upgrade_required`; the site keeps the event queued and alerts. Cloud ingest supports the current and previous event schema versions (expand/contract) |
| A malformed event, wrong site scope or bad signature | Validation | `rejected` into `sync.failures`. Visible, never discarded. Needs an engineer |

**Failure queue.**
- `sync.failures` holds rejected and long-deferred events, with the payload, the reason and the attempts made.
- Failures appear on the site health page, on the cloud's Sites page and in an email alert.
- An engineer resolves each one: fixed and replayed, or formally voided with an audited reason. **Nothing is silently discarded.**

### 8.7 Visibility

- **On the site:** an always-visible sync indicator in staff apps (green: synced within 2 min; amber: catching up; red: offline since …).
- **Site health page:** outbox depth, age of the oldest unacknowledged event, last upload and download, failures, backup age, certificate expiry, disk, UPS state.
- **Per record:** "Saved at Bellfort, not yet synced" until acknowledged, then "Synced". The app never shows "Synced" before the acknowledgement.
- **In the cloud:** a Sites page with lag per site, failures, last heartbeat and software version. Reports show "includes Bellfort data up to 14:32".
- **Alerts:** sync lag over 15 min while the site's heartbeat says it is online; any failure; backup older than 26 h; certificate expiry within 21 days; disk over 80%.

### 8.8 Audit

Every ingest and apply writes a sync audit row: event id, site, result, flags and duration. Site-owned audit-log entries replicate as events like any other record. Security events (sign-ins, permission use, device pairing, overrides) replicate with priority.

---

## 9. Inventory integrity (ADR-046)

### 9.1 Rules

1. **Only movements replicate.** `inventory_movements` (ADR-022) is append-only and keyed by a UUIDv7 created by the owner. `inventory_levels` is computed by `private.apply_movement` **on each side from its own copy of the ledger**. Levels are never sent.
2. **The stock location's site owns its ledger.** Only that site writes movements for its stock locations. The cloud never writes a movement for a site's stock.
3. **Corrections are movements.** Errors are fixed by reversing or adjusting movements, never by editing or deleting.
4. **Counts produce adjustment movements.** A count records counted quantities. The site computes the difference against its own ledger at the count's cut-off and writes one adjustment movement per line.

### 9.2 Event sources

| Source | Movement written by | When |
|---|---|---|
| POS sale | Site (`place_order` local) | At sale |
| Online order sale | Site, when the handed-over group is applied (§5.3), consuming the cloud's allocation reservation (§9.3) | At handover |
| Cancellation, return, refund of items | Site (return movement) | When processed at the site. A refund decided in the cloud arrives as a request |
| Goods receiving | Site | At receipt |
| Transfer between stock locations of one site | Site (paired out and in, one transaction) | At transfer |
| Transfer between sites | Origin site (`transfer_out`), destination site (`transfer_in`), linked by transfer id | Each when it happens; "in transit" in between |
| Adjustment, waste, count | Site | At entry |
| Ingredient consumption (recipes, Phase 3+) | Site, derived from its own sales | At sale or at completion, per recipe rule |

### 9.3 Online sales and allocations (double-selling prevention)

- Local sales check the **local, exact** stock in the same transaction, as ADR-022 already does. Online sales are created in the cloud, which cannot see the site's live stock during a disconnection.
- **Allocation.** For each `tracked` offering listed online, the site grants the cloud an **online allocation**: `stock_allocations (id, site, offering, variant, quantity, valid_until)`, a site-owned fact.
  - The site recomputes grants every few minutes while connected: available = on hand − safety buffer − open online reservations. It caps the grant by a per-item online share.
  - The cloud keeps its **own consumption** facts: `allocation_reservations (id, allocation_id, order_item_id, quantity)`, cloud-owned. Each online order reserves against the remaining allocation inside `api.place_order`, and an item with no allocation left is unavailable online.
  - When the group is handed over, the site writes the real sale movement and marks the reservation fulfilled. A cancellation releases it.
- **During a disconnection** the cloud may still sell up to the remaining allocation; after that the item shows as out of stock online. Online ordering for the site pauses anyway after 2 minutes (§6.4). The allocation also matters when a later version allows online orders to continue during short gaps, and for future multi-site fulfillment.
- **Untracked offerings** (most Kitchen dishes, ADR-022) need no allocation; manual 86 toggles apply (site-owned, §5.2).
- **Residual risk.** A site that is offline cannot lower an allocation it has already granted. The exposure is bounded by the grant size and its `valid_until`, both chosen per item, conservatively for scarce items. Oversells that still occur are flagged and resolved (§9.4).

### 9.4 Oversell handling

When the ledger goes negative or consumption exceeds a grant:
- the movement is recorded (it is a fact);
- the item gets a review flag and a staff alert;
- the online customer gets the standard substitution or refund flow (FR-C-*);
- a monthly report shows oversells by cause, to tune the buffers.

---

## 10. Local network

### 10.1 Topology

- **Wired LOS** with a reserved IP address on a **staff VLAN**, together with the bridge, printers, POS and KDS devices (Wi-Fi SSID mapped to that VLAN). Guest Wi-Fi is isolated from it.
- **Firewall on the LOS:** inbound only TCP 443 (web), from the staff VLAN, plus SSH from the management address. The Postgres, PostgREST, Realtime and Kong ports are bound to the container network and are never exposed on the LAN. No port forwarding on the router. No public IP is required.
- **Outbound from the LOS:** TCP 443 to the cloud (sync API, Supabase Realtime), the off-site backup store, the ACME CA and DNS provider (certificates), the update channel and NTP.
- **Optional remote support access:** an outbound-only tunnel such as Tailscale or WireGuard, or Cloudflare Tunnel for SSH only. Every session is audited and enabled per support case. It is never used to expose the staff apps (Q-31).

### 10.2 Hostnames, DNS and certificates

- **Separate domain.** Location hostnames use a **separate registrable domain** (`<ops-domain>`, for example `makola-ops.com`, to be bought; Q-32). Under ADR-040 the customer session cookie is scoped to `.makolamarketplace.com`. A separate domain keeps customer cookies from ever being sent to an on-premises server.
- **Hostnames:** `pos.<site>.<ops-domain>` and `admin.<site>.<ops-domain>` (for example `pos.bellfort.makola-ops.com`). They are registered in the app registry with the `site` deployment. `getAppUrl()` builds them from the site code and the configured domain; nothing is hard-coded.
- **Split-horizon DNS.** The LOS (dnsmasq), or the router's DNS, answers these names with the LOS address. DHCP on the staff VLAN hands out that DNS server. Public DNS has **no** A records for them, so they resolve only inside the location. The names keep resolving when the internet is down.
- **Certificates.**
  - Publicly trusted certificates (Let's Encrypt) obtained with the **DNS-01** challenge, so the LOS never needs to be reachable from the internet.
  - The ACME client may write only to a dedicated validation zone: `_acme-challenge` is a CNAME delegated to an acme-dns-style zone, so a stolen credential cannot change other records.
  - Renewal starts at one-third of the remaining lifetime. Certificates stay valid during outages far longer than the 72-hour design target. Expiry is alerted 21 days ahead.
  - No private CA is installed on tablets.

### 10.3 Device registration and health

- Devices pair **with the LOS** using ADR-027's protocol (pairing code, hashed token, rotation, revocation), now running in the site database. Pairing works offline.
- The device registry replicates to the cloud for visibility. A cloud administrator revokes a device with a request, which takes effect at the site on the next sync. A site manager revokes it directly and immediately.
- KDS and POS health heartbeats go to the LOS. The LOS reports a site health summary to the cloud.

### 10.4 Service start-up and recovery

- systemd starts the container stack at boot without a log-in. Each service has a restart policy and a health check.
- The site web app starts only after the database is healthy and recovery mode (§7.3) has not been triggered.
- On network loss, the sync agent backs off and retries. Staff apps are unaffected.
- On power loss: the UPS signal → clean shutdown → automatic power-on when power returns (BIOS setting) → normal start.

---

## 11. Makola Local Bridge integration

- **Separation.** The bridge remains a **separate hardware service** (ADR-029). It never reads business tables, never creates orders and holds only its device token. The LOS is the business database and application server.
- **Connection.** The bridge calls `api.bridge_claim_jobs` and `api.bridge_report_job` on the **local** API and subscribes to the **local** Realtime topic. The protocol, leases, journal and `unknown` state are unchanged (ADR-030). Printing therefore needs no internet.
- **Job creation.** Print jobs are created inside the local transaction that triggers them:
  - local orders, payments and transitions (ADR-030);
  - the application of handed-over online orders (§5.3).

  `dedupe_key` prevents duplicates on re-application.
- **Host.** The bridge may run on the LOS itself (Linux). Network ESC/POS printers work unchanged over TCP 9100; USB printers go through a raw queue. ADR-029's Windows service remains valid when a USB printer must hang off a Windows PC. The bridge is the same program, built for each operating system. Spike L1 confirms Linux USB printing for the owner's printers (S-2 variant).
- **Cash drawer.** Drawer kicks are print jobs, so they work offline (Phase 6).
- **Barcode scanners** remain keyboard-wedge devices on the POS. No bridge is needed (unchanged).

---

## 12. Cloud cost and operating cost

### 12.1 Expected cloud usage (one location, either architecture)

Assumptions: 300–600 orders a day across channels; 2 KDS screens; 2–3 POS tablets; 10–20 staff; a catalogue in the low thousands of variants.

| Supabase metric | Cloud-only estimate | Hybrid estimate | Pro plan includes |
|---|---|---|---|
| Database size after 3 years | < 2 GB | < 2 GB (same data, replicated) | 8 GB disk |
| Realtime messages | Order signals × subscribers: well under 1 M a month | Only site wake-up signals: tens of thousands a month | 5 M a month |
| Realtime peak connections | ~10–20 | ~2 per site | 500 |
| Egress | A few GB a month (storefront images served via the CDN) | Similar; sync traffic is a few hundred MB a month | 250 GB |
| API requests | KDS polling (every 15 s per screen goes to Vercel, then the database) dominates: ~350k a month | Polling stays on the LAN | Not separately billed |

**Conclusion.**
- Makola's cloud usage fits inside the Supabase Pro quotas **in both architectures**. The cloud bill is the plan fee plus optional add-ons, not usage.
- The hybrid removes almost all KDS and POS traffic from the cloud. At this scale that saves only cents.
- **Cost reduction is not a reason to choose the hybrid.** It becomes one only at many locations or with heavy realtime use. Sources: [Supabase pricing](https://supabase.com/pricing), [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing); check the current figures before budgeting.

### 12.2 Cost comparison (USD, estimates for planning; verify quotes)

| Item | Cloud-only (A) | Hybrid (B) | Notes |
|---|---|---|---|
| Supabase Pro | $25/month | $25/month | Includes compute credits for the smallest instance; a compute upgrade (+~$15–60) may be needed in either case |
| Supabase point-in-time recovery (optional) | $100/month | $100/month | Optional in both; the hybrid's local PITR reduces the need |
| Vercel Pro | ~$20/month per member | ~$20/month per member | Unchanged |
| LTE/5G failover router + data plan | ~$150–300 once; $20–50/month | Same (recommended in both) | Keeps sync and online ordering running through ISP outages |
| LOS hardware (primary) | — | $600–1,000 once | Mini PC, 16 GB RAM, one 512 GB SSD (ADR-133; the proposal had 32 GB and two NVMe drives, so expect the lower end) |
| Spare LOS on the shelf | — | $600–1,000 once | The same model. ADR-133 chose a spare over a warm standby |
| UPS for LOS and network | $100–200 once (network only) | $200–400 once | — |
| Local backup disk or NAS | — | $100–300 once | — |
| Off-site backup storage | ~$1–5/month (cloud dump) | ~$2–10/month | Object storage at roughly $6–25 per TB-month |
| Separate domain for location hosts | — | ~$15/year | §10.2 |
| Remote access and monitoring | ~$0–20/month | ~$0–30/month | Free tiers often suffice at this size |
| Electricity (LOS ~20–30 W, two units) | — | ~$3–6/month | — |
| **Maintenance labour** | ~1 h/month (reviewing alerts) | **2–5 h/month**: OS and container updates, backup checks, monthly restore test, quarterly DR drill, incidents | At $75–150/h: **$150–750/month** |
| **Engineering to build** | 0 (already designed) | **10–14 weeks** of the current team (§14) | One-off; also delays other features if done before K1 |
| **One-time total** | ~$250–500 | **~$1,500–3,000** (with the spare) | Excluding engineering |
| **Monthly total** | **~$70–200** | **~$240–950** | The difference is mostly maintenance labour |

The figures are planning estimates as of December 2026. Hardware prices vary, and labour may be the owner's own IT provider at a different rate.

### 12.3 Efficiency measures in the hybrid

- **Reads stay on the LAN.** KDS and POS refetches, catalogue reads and reports run against the LOS.
- **Local Realtime** carries the operational signals. The cloud sends one data-free wake-up signal per change batch to each site.
- **Upload batching:** up to 200 events or 512 KB per request.
- **Download** carries only changed entities since the cursor; there are no full re-downloads after the first sync.
- **Pulls run on signal**, with a 60-second idle fallback. There is no tight polling of the cloud.
- **Indexes:** `sync.change_log (site_id, seq)`, `sync.inbox (event_id)`, `sync.outbox_delivery (acked_at) where acked_at is null`.
- **Product images** are cached by the LOS on first use and refreshed by ETag; they are not re-downloaded.
- None of these measures reduces backups, integrity checks or security controls.

---

## 13. Security and data protection

### 13.1 Threats introduced by the hybrid

| Threat | Control |
|---|---|
| Theft of the LOS (it holds customer contact data, staff credential hashes and MFA factors) | Full-disk encryption (LUKS) bound to TPM 2.0 with Secure Boot, so a removed disk is unreadable. **Whole-box theft defeats TPM auto-unlock**; mitigations: locked cabinet, minimal customer PII on the site (§5.2 cached subset), no card data, immediate remote revocation of the site identity, credential rotation runbook (§13.6) |
| A compromised LOS injecting false data into the cloud | The site credential's scope is limited to its own location and outlets; ingest validates referential integrity, ownership, schema and the catalogue version; suspicious facts are flagged; the site identity can be revoked instantly, which stops ingest |
| A compromised LOS reading other locations' data | The download only contains the site's own scope; the site credential cannot call any other function |
| Exposure of cloud secrets | The LOS **never** holds `SUPABASE_SECRET_KEY` or any cloud service-role credential. It holds only its site credential, which can call only the `api.sync_*` functions |
| Exposure of local secrets to devices and browsers | The **local** stack has its own keys. The local secret (service-role) key lives only on the LOS, used only by its server code (the same rule as `packages/database/src/admin.ts`). Browsers and devices get the local publishable key plus their session or device token |
| LAN attackers | Staff VLAN; the LOS listens only on 443 to the staff VLAN; database ports never exposed; TLS everywhere on the LAN with public certificates |
| Malicious update | Pull-based updates of signed container images (cosign) and signed provisioning bundles, verified before they are applied |

### 13.2 Site identity

- Each LOS is a registered site server, a new device kind in ADR-027: `site_server`. It pairs once with the cloud through a manager with `devices.manage` and MFA.
- It receives a 256-bit token, stored in the cloud only as a hash. On the LOS it sits in the encrypted volume, readable only by the sync agent's service user. It rotates every 30 days.
- Recommended in addition: **mutual TLS** with a per-site client certificate for the sync API.
- Revocation is immediate: ingest and pull refuse the site. The site keeps operating locally, and the cloud shows its data as stale.

### 13.3 Staff authentication at the location

This section applies the unified staff identity (ADR-047, [SECURITY §12](SECURITY_AND_PERMISSIONS.md#12-unified-staff-identity-and-workspaces-adr-047)) to the location.

- **One identity.** Staff use the same account online and offline. There are no local-only accounts and no duplicate accounts per site.
- **Credentials.** Staff accounts are cloud-owned (§5.2). The site receives the accounts of staff assigned to it: username, password hash (bcrypt, never the password), status and verified MFA factors (Q-29). As built (ADR-137): active staff whose roles or grants reach the site's location, never a platform admin (`staff.manage`), with every recovery and change token blanked. PIN hashes are replicated too, once PINs exist (Phase 6, Q-35).
- **Cached permission policies.** Replicated read-only to the site, each with its version:
  - the permission catalogue;
  - roles and role permissions;
  - assignments and individual grants (with expiry dates);
  - the workspace registry;
  - each employee's default workspace.

  The local `my_outlets()` and `my_workspaces()` evaluate them exactly as in the cloud, **so offline sign-in never bypasses the permission model**. Workspaces that need the cloud (remote management, platform settings) show as `offline_unavailable`.
- **Secure local sign-in.**
  - Staff sign in on the location hosts (`pos.<site>.<ops-domain>`, `admin.<site>.<ops-domain>`) with the same username and password, verified by the local Auth service against the replicated hash.
  - Sessions are host-only HttpOnly cookies on the location hosts. Session families and the handoff between the two location hosts work as in the cloud (§12.4).
  - Sign-in throttling and lockout are enforced locally.
- **Offline session expiry.** The family's 12-hour cap and the POS idle lock apply unchanged. A family started on the site never becomes a cloud session; cloud and site sessions are separate.
- **PIN or access code (from Phase 6, Q-35).** PIN unlock, cashier switching and manager approvals on registered terminals work offline against the replicated PIN hashes, with the same lockout rule.
- **Manager approval and verification.** Approvals (§12.6) are verified locally: password plus TOTP, or PIN. They create site-owned approval records, which sync up with the action they authorized.
- **Password changes and resets** happen only in the cloud (online). They reach the site on the next sync. Until then the old password keeps working at the site, so a manager who suspects a compromised password suspends the account locally.
- **Replicating MFA factors.** TOTP secrets are needed for offline MFA and step-up. Replicating them is a deliberate trade-off. They are stored in the encrypted volume; the alternative is that privileged actions become impossible during an outage. Owner decision (Q-29); the alternative is "privileged actions only when connected".
- **Audit synchronization.** Authentication events are site-owned and sync to the cloud **ahead of other events**:
  - sign-ins and failed attempts;
  - lockouts;
  - handoffs;
  - PIN uses;
  - approvals;
  - local suspensions;
  - freshness-limit expiries and extensions.

  The cloud's security view shows them with their site and `occurred_at`.

### 13.4 Permission changes while disconnected

| Situation | Behaviour |
|---|---|
| The cloud suspends a staff member or removes a role during an outage | It takes effect at the site on reconnection. Every action the person took meanwhile is accepted as a fact, flagged `permission_revoked`, and alerted to the owner. **Local suspension:** a site manager can suspend any staff member at the site immediately, even offline (site-owned fact, replicated up) |
| The site is offline for longer than the **credential freshness limit** (72 hours since the last successful download) | Roles marked as privileged (refunds, voids, price overrides, stock adjustments above a threshold, user management, device pairing) are disabled at the site. Selling, the KDS and receiving continue. A site manager can extend the limit once by 24 h with MFA, audited |
| A device is revoked in the cloud while the site is offline | It takes effect at reconnection; a site manager can revoke locally at once |
| A cashier's session reaches 12 h | Signed out, as online |
| The cloud changes a role or grant while the site is **online** | Delivered within seconds through the change log (§8.4) and effective at the site on the next request; the cloud itself applies it immediately |
| An individual grant expires during an outage | It stops at `expires_at` using the site's clock; no sync needed |

### 13.5 Data at rest and minimisation

- **On the LOS:** the full-disk encryption described above. Database backups are encrypted before they leave the host.
- **Customer data on the site** is limited to the cached subset (name, phone, email of customers seen at the site in the last 12 months) plus the customers of orders present on the site. No addresses beyond those of the site's delivery orders. No payment data beyond card brand and last 4 digits.
- **Logs** scrub names and phone numbers (as the bridge does).
- **Local audit log:** append-only, replicated up, and retained locally for 90 days.

### 13.6 Incident runbook

If the LOS is lost or compromised:
1. revoke the site identity in the cloud;
2. revoke every device of the site;
3. force a password reset for the staff assigned to it and re-enrol their MFA;
4. rotate the off-site backup encryption key;
5. issue new certificates;
6. provision the replacement (§7.4).

---

## 14. Delivery plan (Phase L)

**Recommended sequencing.**
- Do **L2 (sync-ready schema)** before K1 production data exists. It is cheap, and retrofitting it later means migrating live data.
- Launch K1 cloud-only with LTE failover and the manual fallback (ADR-039 still in force).
- Then build the rest of Phase L, together with or right after Phase 3b. The bridge and the LOS share the location hardware.
- The alternative, building everything before K1, delays the launch by roughly the full phase.

| ID | Milestone | Key tasks | Acceptance criteria |
|---|---|---|---|
| L0 | Approval | Owner decisions Q-26 to Q-33; ADR-044 to 046 accepted or amended | Recorded in DECISIONS.md |
| L1 | Spike (2 weeks) | Self-hosted Supabase on the proposed mini PC: unattended start, power-cut recovery, migrations applied unchanged, pgTAP green against it; split DNS + DNS-01 certificate; LAN latency for POS and KDS; Linux USB/network printing for the owner's printers; pgBackRest restore | Every item passes, or the fallback (plain Postgres with shims) is chosen and recorded |
| L2 | Sync-ready schema (1–2 weeks, before K1 data). **Done 2026-12-21: migration 0046, ADR-076** | Migrations: `owner_site_id` and `origin` columns; UUIDv7 defaults; daily counters partitioned by origin (amends ADR-025); `outlet_availability` table (site-owned 86); `sites` and the `site_server` device kind; `sync` schema (outbox, delivery, inbox, change_log, requests, failures, ownership_rules); `private.assert_owner()` guard | pgTAP: ownership guards; counters cannot collide; the existing 263 tests still pass |
| L3 | Sync engine (4–5 weeks) | Outbox writes in every `private.*` mutation; `api.sync_ingest`, `api.sync_pull`; `apps/sync` agent; handover protocol; requests; review flags; failure queue; status UI | Fault-injection soak (G-11) |
| L4 | Site deployment (2 weeks) | Provisioning as code; container stack; update agent; backups L1 and L2; health page; cloud Sites page; alerts; standby replication | A restore drill passes (G-12); failover to the standby in < 15 min |
| L5 | Apps on the site (2 weeks) | `MAKOLA_DEPLOYMENT=site`; app registry site hosts; POS, KDS and operations on the LOS; bridge pointed at the LOS; sync indicators; online ordering pause rule; allocations (ADR-046) | 72-hour offline simulation (G-13) |
| L6 | Pilot (2 weeks) | Install at the location; run in parallel with the cloud POS for one week, then cut over; train staff on sync status and recovery | The owner signs off; **only then** is ADR-039 superseded and offline operation described to staff |

**New gates.**
- **G-11 — sync soak.** 10,000 mixed events with injected connection drops, duplicate deliveries, agent kills mid-batch and out-of-order retries. The result must be **0 lost events, 0 duplicate orders, movements or payments, and 0 silent discards**. Inventory levels on both sides must equal the replay of the ledger.
- **G-12 — restore and resync.** A restore from an off-site backup to new hardware, then recovery mode (§7.3), ends with cloud and site agreeing on every site-owned record and no reused order number.
- **G-13 — 72-hour offline simulation** at the location (staging hardware). Covered: sales, KDS, printing, receiving, counts, a credential-freshness expiry, and online ordering paused and resumed. On reconnection the backlog synchronises within 15 minutes with correct flags.

---

## 15. Changes to existing decisions and rules (on approval)

| Existing | Change |
|---|---|
| ADR-039 (cloud-dependent, no offline claims) | Superseded by ADR-044 **only after** pilot L6 passes. Until then it stays in force, and CLAUDE.md's "Never claim offline operation" stays |
| ADR-008 and the rule "orders are created only through `api.place_order`" | Every order is still **created** by `api.place_order`, in the cloud or at a site (same function). The cloud's sync ingest **replicates** a site-created order. It does not create a new one and never re-prices; it validates and flags (ADR-045) |
| ADR-010 (Vercel + Supabase) | Adds on-premises hosting for staff apps at each location |
| ADR-025 (order numbering) | Daily counters partitioned by origin (§5.4) |
| ADR-027 (devices) | Adds the `site_server` kind; device registry site-owned and replicated |
| ADR-028 (KDS) | Unchanged in behaviour; served by the LOS; local Realtime |
| ADR-029 (Local Bridge) | Talks to the LOS; may run on Linux; still gated by its own approval and spike |
| ADR-030 (print jobs) | Created in the site database; online orders' jobs created when they are applied at the site |
| ADR-038 (realtime) | Operational signals are local; the cloud signals sites only to wake their sync agents |
| ADR-022 (inventory ledger) | Adds owner-site ledgers and online allocations (ADR-046) |
| ADR-024 (multi-location) | Each location gets its own LOS, site code and hostnames |
| The CLAUDE.md rule on `SUPABASE_SECRET_KEY` | Extended: the **local** secret key is likewise server-only on the LOS; the cloud secret key never leaves the cloud |

---

## 16. Risks of this proposal

| Risk | Mitigation |
|---|---|
| The LOS becomes the new single point of failure | UPS, standby server, tested restore, manual fallback retained (§6.5, §7) |
| Sync defects silently diverge the two copies | Single-writer design; idempotent events; ledger-replay checksums run nightly (per-site counts and sums compared between cloud and site); G-11 soak; failure queue |
| Schema evolution across the cloud and offline sites | Expand/contract migrations; ingest supports the current and previous event schemas; sites update by pull; `min_site_version` |
| Operational burden on a small business | Provisioning as code; automatic updates in a maintenance window; clear health page; a support arrangement (Q-28) |
| Scope and schedule: Phase L is large | L2 is done early and cheaply; the rest follows K1; the pilot runs in parallel with the cloud POS before cut-over |
| Overpromising offline payments | Explicit limitations (§6.2–6.3); no offline card mode without an owner decision |
| Staff misunderstanding "saved" versus "synced" | Visible sync states; training in L6 |

---

## 17. Sources consulted

- Supabase: [pricing](https://supabase.com/pricing), [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing), [self-hosting with Docker](https://supabase.com/docs/guides/self-hosting/docker).
- Offline card payments: [Stripe Terminal offline mode](https://docs.stripe.com/terminal/features/operate-offline/overview), [Adyen offline payments](https://docs.adyen.com/point-of-sale/offline-payment), [PayPal offline payments](https://www.paypal.com/us/cshelp/article/what-are-offline-payments--help1311).

All checked on 2026-12-20; verify before purchase or budgeting.
