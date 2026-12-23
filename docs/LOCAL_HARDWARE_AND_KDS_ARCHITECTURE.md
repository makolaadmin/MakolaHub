# Local Hardware and Kitchen Display System Architecture

> Status: **Phase 0 specification, for review.** Created 2026-12-19 as part of the architecture review ([ARCHITECTURE_REVIEW.md](ARCHITECTURE_REVIEW.md)).
>
> - **KDS:** design accepted (ADR-028). Built in Phase 2 (M2.6).
> - **Device identity:** accepted (ADR-027).
> - **Print jobs in the cloud:** accepted (ADR-030).
> - **Offline-first proposal (2026-12-20):** a Local Operations Server at each location (ADR-044, **approved, built after K1**) will host the KDS and the bridge's API locally, so ordering, the KDS and printing continue without the internet. Until it is piloted, this document's cloud-dependent design and §9.3 apply. See [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md).
> - **Makola Local Bridge:** **proposed, owner approval needed** (ADR-029). No bridge code is written until this document's interfaces are approved, the printer questions are answered (Q-15, Q-16, Q-18), and the hardware spike in §15 passes.
>
> Related: [DATABASE_DESIGN.md §6, §7, §11](DATABASE_DESIGN.md#11-devices-kds-screens-and-printing-p2p3), [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md), ADR-024 to ADR-039.

---

## 1. Summary, scope and what is not promised

The location needs two things the cloud application cannot do alone:

1. **A Kitchen Display System (KDS):** screens in the kitchen showing every Kitchen order to prepare, from every channel.
2. **Unattended printing:** kitchen tickets and customer receipts, later a cash drawer and other peripherals, without anyone keeping a browser tab open.

The design has two parts:

| Part | What it is | Where it runs |
|---|---|---|
| **KDS** | A page of the web application, opened on a screen in the kitchen. It reads fulfillment groups and moves them through the state machine. | Any modern browser (tablet, TV with a mini PC, all-in-one). Served by the existing deployment at `admin.makolamarketplace.com/kds`. |
| **Makola Local Bridge** | A small background service that connects **outbound** to the cloud, receives print jobs for its printers, prints them and reports the result. | One Windows PC (or later a mini PC) on the location's network, running as a Windows service |

Neither part creates orders. The cloud database stays the only system of record. Orders, fulfillment groups and print jobs are created only by the order core and the transition function (DATABASE_DESIGN §7.1, invariant 6).

**What this design does not promise** (ADR-039):
- **No offline ordering.** If the location's internet connection or the cloud is down, no new orders can be created at the POS or online. The KDS cannot receive new orders or change statuses. The bridge cannot receive new print jobs.
- **What still works during an outage:** jobs the bridge had already claimed finish printing, KDS timers keep counting on the screen already shown, and a documented manual fallback (§9.3) keeps the counter running.
- A genuine offline architecture (local order store, local numbering, conflict resolution) is a separate future project (§13.3). It is not part of v1.

---

## 2. Architecture

```mermaid
flowchart TB
  subgraph Cloud
    WEB["Next.js app (Vercel)<br/>admin. · pos. · kitchen. · store."]
    subgraph SB["Supabase"]
      DB[("Postgres<br/>order core · print_jobs · devices")]
      RT["Realtime<br/>data-free signals"]
    end
    WEB --> DB
    DB -- realtime.send --> RT
  end

  subgraph LAN["Location network (behind NAT, no inbound ports)"]
    KDS["KDS screen<br/>browser · device cookie"]
    POS["POS tablet<br/>browser · registered terminal"]
    BR["Makola Local Bridge<br/>Windows service"]
    KP["Kitchen printer<br/>Ethernet · TCP 9100"]
    RP["Counter receipt printer<br/>USB · Windows spooler"]
    CD["Cash drawer (Phase 6)<br/>via receipt printer"]
    SC["Barcode scanner (Phase 5)<br/>USB HID into POS"]
  end

  KDS -- "HTTPS: page, board, transitions" --> WEB
  KDS -- "WSS: subscribe sig:topic" --> RT
  POS -- HTTPS --> WEB
  BR -- "HTTPS: RPC (claim, report, heartbeat)" --> DB
  BR -- "WSS: subscribe sig:topic" --> RT
  BR -- "raw ESC/POS" --> KP
  BR -- "RAW spool job" --> RP
  RP -. "drawer kick pulse" .-> CD
  SC -. keystrokes .-> POS
```

**Every connection starts at the location and goes out over HTTPS/WSS on port 443.** Nothing listens for connections from the internet. The bridge talks to printers on the LAN or over USB. Its only listening socket is a status page bound to `127.0.0.1`.

### 2.1 Responsibilities

| Component | Does | Never does |
|---|---|---|
| Order core (Postgres) | Creates orders and groups; evaluates print routes; creates print jobs in the same transaction; emits signals | Talk to hardware |
| Transition function | Moves groups through the state machine for staff and KDS devices; creates `on_accept`/`on_ready` print jobs | Create orders |
| KDS page | Shows the board for its outlet; sends transitions and reprint requests | Create, edit or cancel orders; record payments; change the catalogue |
| Local Bridge | Claims jobs for its own printers; renders and prints them; reports status and printer health | Create jobs; read orders; hold Supabase credentials beyond its device token; store payment data |
| Printers | Print bytes they receive | Talk to the cloud (except future cloud-direct models, §3.3) |

### 2.2 End-to-end flow: a mixed POS order

```mermaid
sequenceDiagram
  participant POS as POS (pos.)
  participant DB as Order core
  participant RT as Realtime
  participant KDS as Kitchen KDS
  participant BR as Local Bridge
  participant KP as Kitchen printer
  participant RP as Counter printer

  POS->>DB: api.place_order (Jollof [Kitchen] + water [Store], terminal token)
  Note over DB: one transaction: order 1042 · group 1042-K (pending → accepted, auto-accept)<br/>· group 1042-S (completed, counter handover)<br/>· print_jobs: kitchen_ticket(1042-K → Kitchen printer, on_accept)<br/>· signals for the Kitchen outlet, the Store outlet and the location
  DB-->>POS: order_ref MK-261219-1042, groups
  DB->>RT: {kind: groups_changed} on sig:kds-topic, sig:bridge-topic, outlet/location topics
  RT-->>KDS: signal (no data)
  KDS->>DB: api.kds_board(screen) → snapshot (1042-K, Kitchen items only)
  RT-->>BR: signal (no data)
  BR->>DB: api.bridge_claim_jobs → job (lease 60 s)
  BR->>DB: report printing
  BR->>KP: ESC/POS bytes
  BR->>DB: report printed
  POS->>DB: api.record_counter_payment(cash) → payment succeeded
  Note over DB: on_payment route → customer_receipt job for the Counter 1 printer
  BR->>DB: claim → print → report
  BR->>RP: receipt
```

The Store group is handed over at the counter and is never on the Kitchen screen or the kitchen ticket. Fulfillment (`1042-K` accepted), payment (paid) and printing (ticket printed, receipt printed) each have their own status.

---

## 3. Technology recommendation

### 3.1 Options evaluated

| Option | Unattended? | Fit | Verdict |
|---|---|---|---|
| **A. Node.js LTS + TypeScript service** (Windows service) | Yes | Same language and tooling as the monorepo. Shares the print-document schema and the ESC/POS renderer with the web app (dashboard previews use the same code). Good TCP support. Needs a small FFI layer for Windows spooler printing and DPAPI. | **Recommended** |
| **B. .NET 10 LTS worker service** | Yes | First-class Windows service hosting, spooler P/Invoke, DPAPI, MSI tooling. A second language and toolchain; print documents would be rendered by separate code. | **Fallback** if the spike shows Node friction with USB spooling or credential storage |
| C. Electron or Tauri desktop app | Only while a user is logged in | Needs a desktop session and a visible app; heavier; sleeps with the user session | Rejected |
| D. Browser printing (WebUSB/WebSerial, kiosk silent printing) | No | Needs an open, focused browser and user gestures; Chromium only | Rejected: violates "do not rely on a browser for unattended printing" |
| E. QZ Tray or similar browser-to-printer agents | No | Still browser-driven; Java runtime; licensing | Rejected |
| F. PrintNode (hosted print SaaS with its own client) | Yes | Fast to adopt, but a third party sees ticket and receipt content (customer names), with a monthly cost and less control over idempotency and status | **Stopgap only**, if printing is needed at K1 before the bridge is ready (Q-16) |
| G. Cloud-direct printers (Star CloudPRNT, Epson Server Direct Print) | Yes | The printer polls the cloud over HTTPS, so no PC is needed. Only specific network models; no USB; no other peripherals. | **Complementary.** Supported later as a `printers.delivery` adapter on the same print-job model (ADR-030) |

### 3.2 Recommended stack (ADR-029, proposed)

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Node.js LTS (24 today, matching the platform) | Pinned per release |
| Language | TypeScript, strict | `apps/bridge` in the monorepo |
| Packaging | esbuild single-file bundle plus the official `node.exe`, wrapped as a Windows service with **WinSW**; installer as a signed **MSI** (WiX) | Node single-executable applications (`node:sea`, present on the dev machine) are a later option. The SEA build is untested. |
| Network printing | Raw TCP 9100 with ESC/POS; real-time status queries (`DLE EOT`) where the printer supports them | Primary recommendation for kitchen printers |
| USB printing | Windows spooler, RAW datatype (`OpenPrinter` / `StartDocPrinter` / `WritePrinter`) through **koffi** FFI | Spike S-2 |
| Credential storage | Token file encrypted with **DPAPI** (via koffi) and protected by an NTFS ACL (service account plus Administrators) | Spike S-4 |
| Local journal | SQLite through `node:sqlite` (verified working on Node 24.7; it prints an ExperimentalWarning), with `better-sqlite3` as the fallback | Stores job states for dedupe and recovery (§8.3) |
| Rendering | `packages/print`: zod schema for print documents, an ESC/POS renderer (text, bold, double size, cut, QR, code pages) and an HTML preview renderer | Shared with the web app |
| Cloud client | `@supabase/supabase-js` (RPC + Realtime) using the **publishable** key and the device token header | No secret key, ever |
| Logs | Structured JSON lines, rotated daily, kept 14 days, with PII scrubbing (order numbers allowed; names and phones removed) | |

### 3.3 Why the print model is transport-agnostic
A print job is a cloud record with a target printer and an immutable document. **How** it reaches the printer is the printer's `delivery` property:
- `bridge` in v1;
- `cloudprnt` or `epson_sdp` later.

Routing, deduplication, status and reprints are identical for every transport. Adopting cloud-direct printers later, or replacing the bridge, changes no tables and no order-core code.

---

## 4. Cloud–local communication

### 4.1 Channels

| From → to | Transport | Purpose | Authentication |
|---|---|---|---|
| Bridge → Supabase REST | HTTPS 443, `POST /rest/v1/rpc/<fn>` | Heartbeat, claim, report, rotate | Publishable key (public) **plus** `x-makola-device-token` header, checked by `private.require_device` |
| Bridge → Supabase Realtime | WSS 443 | Subscribe to public topic `sig:{signal_topic}` for wake-up signals | Publishable key. The topic is a per-device 128-bit secret. |
| KDS browser → web app | HTTPS 443 (`admin.` host) | Page, board snapshots, transitions, reprints | httpOnly device cookie, read by server code and passed to RPCs as the header |
| KDS browser → Supabase Realtime | WSS 443 | Wake-up signals | As for the bridge |
| Staff browsers → Supabase Realtime | WSS 443 | Private topics `outlet:{id}` / `location:{id}` | Staff JWT (short-lived access token from a same-origin endpoint, §10) |

**Why the bridge calls Supabase directly rather than going through the web app:**
- one fewer hop and no serverless cold starts;
- Realtime is Supabase anyway;
- printing keeps working if only the web host is down;
- the security boundary is the SQL function in both cases.

The cost is coupling to the RPC surface. It is handled by versioning (§4.3).

### 4.2 Timing

| Mechanism | Interval | Notes |
|---|---|---|
| Wake-up signal | Immediate (typically < 1 s) | Hint only; the bridge then calls `bridge_claim_jobs` |
| Claim poll | Every 10 s when idle; immediately after each finished job | Guarantees delivery even if Realtime is down. An empty claim is cheap. |
| Heartbeat | Every 30 s | Sends printer statuses and versions. The device is marked offline after 90 s without contact. |
| KDS refetch | On signal (debounced to at most one per second) and every 15 s | Full snapshot |
| Token rotation | Every 30 days, or when the server returns `rotate_due` | §5.4 |

All lease durations, expiry times and "late" calculations use **server time** (`now()` in SQL, and `server_now` returned to the KDS). Device clocks are never trusted.

### 4.3 Protocol versioning
- Every bridge call sends `protocol: 1` and the bridge version.
- Device functions are additive. Breaking changes get new function names (`api.bridge_claim_jobs_v2`).
- `platform_settings.min_bridge_version` lets the server answer `MAKOLA_BRIDGE_UPGRADE_REQUIRED`. The bridge then keeps finishing claimed jobs, stops claiming new ones, raises an alert and shows the message on its status page.

### 4.4 Network requirements at the location
- Outbound TCP 443 to `<project-ref>.supabase.co` (HTTPS and WSS) for the bridge, plus `admin.makolamarketplace.com` for KDS screens.
- `HTTPS_PROXY` and the Windows certificate store are honoured (Node's `--use-system-ca`), so corporate proxies work.
- LAN access from the bridge PC to printers on TCP 9100.
- No port forwarding, no inbound firewall rules, no static public IP.

---

## 5. Device registration and authentication

### 5.1 Device kinds (ADR-027)

| Kind | Example | Default capabilities | Scope |
|---|---|---|---|
| `local_bridge` | Back-office PC service | `print.receive` | Location: only printers whose `bridge_device_id` is this device |
| `kds_display` | Kitchen pass screen | `kds.view`, `kds.transition`; optional `kds.complete`, `kds.reprint` | One outlet (`division_location_id`) |
| `pos_terminal` | Counter till: any computer, laptop or tablet (ADR-031; built in M2.7, ADR-058) | `pos.station` (identity for receipts and audit). Staff still sign in, and their own permissions apply. | Location |
| `customer_display` | Future | `display.view` | Paired POS terminal |

A device has no permissions of its own beyond these capabilities. Where staff identity is needed (POS orders, payments), a signed-in staff member performs the action **on** the device. The device records where it happened; the staff session records who did it.

### 5.2 Pairing

```mermaid
sequenceDiagram
  actor M as Manager (admin., devices.manage, MFA)
  participant W as Web app
  participant DB as Database
  participant D as New device (KDS browser or bridge)

  M->>W: Devices → Add device (kind, name, location, outlet)
  W->>DB: api.create_device(...)
  DB-->>W: device (pending_pairing) + pairing code "7KQ4-M9TX" (valid 10 min)
  W-->>M: shows code (and a QR for KDS screens)
  alt KDS display
    D->>W: admin.makolamarketplace.com/kds/pair → enter code
    W->>DB: api.device_pair(code, platform_info)
    DB-->>W: token (once), signal_topic, config
    W-->>D: Set-Cookie mk-device=…; HttpOnly; Secure; SameSite=Strict; Path=/kds; Max-Age=34560000
  else Local Bridge
    D->>DB: makola-bridge pair 7KQ4M9TX → api.device_pair(code, platform_info)
    DB-->>D: token (once), signal_topic, config
    D->>D: store token DPAPI-encrypted, ACL-protected
  end
  DB->>DB: status active · audit_logs(device.paired)
```

- **Codes.** 8 characters from an unambiguous 31-character alphabet. Single use, valid for 10 minutes, at most 5 attempts per code. Global pairing attempts are rate-limited per IP hash.
- **Codes are hashed.** Only the hash is stored; the code is shown once.
- **Tokens.** 256 random bits, base64url-encoded, returned **once**. Only the SHA-256 hash is stored. No server-side pepper is needed because the token has full entropy.
- **As built (M2.6, ADR-056):** the database does not see client IPs, so the global limit is a brake of 30 failed attempts in 10 minutes across all codes. The pairing dialog shows the code and the pairing address; there is no QR code yet.

### 5.3 Using the token
- Each device request carries `x-makola-device-token`, never in a URL.
- `private.require_device(capability)` performs these steps:
  1. hash the token;
  2. find an `active` device, also accepting `token_hash_previous` inside its grace window;
  3. check the capability;
  4. update `last_seen_at` (throttled);
  5. return the device.

  Every query inside the function filters by that device's location or outlet.
- KDS browsers never see the token. It lives in an httpOnly cookie that only the server reads.

### 5.4 Rotation
1. Rotation happens every 30 days, or on demand from the dashboard. The device calls `api.device_rotate_token()`.
2. The server moves the current hash to `token_hash_previous` (valid for 24 hours), stores the new hash and rotates `signal_topic`.
3. The bridge writes the new token atomically (write a temporary file, then rename) and switches to it. The first call made with the new token clears the previous hash early.
4. For a KDS screen, the server rotates the token during any request after `rotate_due` and re-sets the cookie.

### 5.5 Revocation
- `api.revoke_device(device, reason)` (`devices.manage`) takes effect immediately:
  - status becomes `revoked`;
  - the token hash is kept, so the next request can be answered with `MAKOLA_DEVICE_REVOKED` rather than "unknown token"; a revoked hash authorises nothing (ADR-056);
  - the signal topic is rotated;
  - the action is audited.
- The next request from the device returns `MAKOLA_DEVICE_REVOKED`:
  - A **KDS screen** shows "This screen has been disconnected by a manager", with a "Pair again" button, and clears its cookie.
  - A **bridge** stops claiming, finishes nothing new, purges job documents from its journal, and shows "Revoked" on its status page.
- Jobs for printers driven by a revoked bridge stay `queued`. The dashboard raises "No active bridge for printer Kitchen pass" until the printer is assigned to another bridge.
- To replace a PC or screen: revoke the old device, then create and pair a new one.

### 5.6 Association with the business and location
- A device's `location_id` is set by staff at creation and cannot be changed. Moving a device to another location means re-pairing.
- A bridge sees only its own printers and their jobs. A KDS display sees only its outlet. The platform serves one business (ADR-037), so "authorized business" means "a location of this platform". The location binding is the enforced boundary.

### 5.7 Why not Supabase Auth accounts or shared staff logins
- Shared staff logins on kitchen screens mean shared passwords and no per-screen revocation. They also give a person's full permissions to a wall-mounted screen.
- A Supabase Auth user per device would carry a general-purpose session (table access through RLS, refresh tokens) where a narrow capability token is enough. It would also mix devices into staff account management.
- The reference app used hashed device tokens successfully. The same proven idea is applied here, generalised to every device kind.

### 5.8 Health monitoring
- **Heartbeat** (30 s): app version, uptime, queue depth, journal size, and for each printer `status` (`online`, `offline`, `paper_out`, `paper_low`, `cover_open`, `error`) with detail.
- **Dashboard** (admin. → Devices): a status pill per device and printer, last seen, version, and recent errors.
- **Alerts:**
  - a banner on the Kitchen dashboard, KDS and POS when a printer they depend on is not `online`, or its bridge has not been seen for more than 90 s;
  - optional email to managers through the outbox (Phase 3).
- **Device offline does not block ordering.** Orders still reach the KDS; tickets queue until the printer returns or expire (§8.5).

---

## 6. Printer configuration and routing

### 6.1 Printers
Staff with `print.configure` add printers in admin. → Devices → Printers:

| Field | Values |
|---|---|
| Bridge | Which bridge drives it (same location) |
| Connection | **Network (raw TCP 9100)**: IP and port. Use a DHCP reservation or a static IP. **Windows printer (USB)**: the installed printer's name, as reported by the bridge in its heartbeat. |
| Driver | ESC/POS (v1) |
| Paper | 80 mm (48 characters) or 58 mm (32 characters); code page |
| Capabilities | Cutter, drawer kick, QR, logo, status query (auto-detected by a test print where possible) |

- The server rejects `network_raw` hosts outside private address ranges (RFC 1918, link-local), so a printer record cannot point the bridge at an internet address. The bridge checks again before connecting.
- **Recommendation:** Ethernet printers for the kitchen. They report status better than USB, work from any bridge on the LAN, and survive a PC reboot without spooler state.

### 6.2 Routing rules
A route says: *when this kind of event happens to a matching order or group, print this document on this printer.*

| Criterion | Meaning |
|---|---|
| Document type | `kitchen_ticket`, `store_pick_ticket` (Phase 5), `customer_receipt`, `order_summary`, `drawer_kick` (Phase 6) |
| Trigger | `on_submit`, `on_release`, `on_accept`, `on_ready`, `on_payment`, `manual_only` |
| Division | Kitchen / Store / any |
| Prep station | A specific station / any. Kitchen tickets are split per station. |
| Channels | online / pos / phone / integration / any |
| Fulfillment methods | pickup / delivery / counter handover / any |
| POS terminal | For receipts: the terminal that took the order or recorded the payment |
| Printer, fallback printer, copies | |

**Semantics:**
1. **Every** active route that matches fires, so one ticket can go to a station printer and an expo printer.
2. Each fired route creates one job per matching station, guarded by the dedupe key `auto:{type}:{source}:{station}:{printer}:{trigger}`. Retries, double events and replays therefore cannot create a second automatic job.
3. Routes are evaluated **inside** the transaction that caused the event (ADR-030). A job exists only if the order or transition committed, and every committed order that matches a route has its job.

### 6.3 Example configuration for this location

| Route | Type | Trigger | Match | Printer → fallback |
|---|---|---|---|---|
| Kitchen tickets | kitchen_ticket | on_accept | Division Kitchen, any channel, any method | Kitchen pass → Counter receipt |
| Counter receipts | customer_receipt | on_payment | Channel pos/phone, terminal "Counter 1" | Counter receipt |
| Online pickup slip (optional) | order_summary | on_ready | Channel online, method pickup | Counter receipt |
| Store pick tickets (Phase 5) | store_pick_ticket | on_release | Division Store, method pickup | Store printer |

The trigger defaults (kitchen ticket on accept, receipt on payment) are proposals pending Q-18.

### 6.4 Validation and testing
- When a route changes, the dashboard warns about:
  - an outlet that accepts orders but has no kitchen-ticket route (when printing is enabled);
  - a POS terminal with no receipt route;
  - a printer with no active bridge;
  - two routes that would print the same document twice on the same printer.
- **Test print:** `api.test_print(printer)` creates a manual job with a test document. The bridge status page can also print a local test page without the cloud.
- **Effect of edits.** Route and printer edits apply to jobs created afterwards. Queued jobs keep their printer unless a fallback is applied (recorded as an event).

---

## 7. Kitchen Display System (KDS)

### 7.1 Role and boundaries (ADR-028)
The KDS is an **operational interface for fulfilling Kitchen orders**. It is **not an ordering channel**:

- It shows **fulfillment groups** of its outlet, from **every** channel: Kitchen online, cashier POS, phone, and future integrations.
- It can only **read** groups and **transition** them through `private.transition_fulfillment` (the same function staff use), and request **reprints**.
- It cannot create, edit or cancel orders, record payments or change the catalogue. There is no code path from the KDS to `place_order`, so the KDS cannot create duplicate orders or groups (DATABASE_DESIGN §7.1, invariant 6).

Two access modes share one implementation:

| Mode | URL | Actor | Use |
|---|---|---|---|
| **Paired display** | `admin.makolamarketplace.com/kds` | The device (`kds_display`) | Wall or counter screens with nobody signed in |
| ~~**Staff mode**~~ | ~~`admin.makolamarketplace.com/kitchen/kds`~~ | Retired by ADR-059 (2026-12-21): Admin → Devices sets screens up and the board runs only on paired screens; the address redirects to the setup page | — |

### 7.2 What a ticket shows

`api.kds_board(screen)` returns a snapshot of the outlet's groups:
- in `pending`, `accepted`, `preparing`;
- in `ready` for `ready_visible_minutes`;
- in `held/scheduled` when the screen shows "Upcoming";
- recently `cancelled` groups, for 2 minutes.

| Field (owner's requirement) | Source | Shown as |
|---|---|---|
| Order number | `orders.display_number`, `fulfillment_groups.label` | **1042** (large), `1042-K` small. Add-ons: "Add-on to 1039". |
| Source / channel | `orders.channel`, `origin_app`, `external_source` | Badge: **ONLINE**, **POS**, **PHONE**, or the partner name |
| Customer | `contact_name` | First name and last initial ("Ama B."). No phone, email or address on the KDS. |
| Items, quantity, modifiers | `order_items` (+ modifiers) of **this group only** | `2× JOLLOF L` with modifiers indented, using `kitchen_name` when set. With a station filter, only that station's items, plus "+3 items at other stations". |
| Special instructions | `order_items.notes`, `orders.customer_note` | Highlighted line per item; order note at the top |
| Order creation time and elapsed time | `placed_at`, `released_at` | "Placed 12:03". Elapsed since release, computed with `server_now` (no device clock drift). |
| Collection / delivery information | `method`, `scheduled_for` | "PICKUP · ASAP", "PICKUP · 12:30 (scheduled)", "DELIVERY · due 12:45", "COUNTER" |
| Payment information | `orders.payment_status`, payment methods | "PAID · ONLINE", "PAID · CASH", "UNPAID · PAY AT PICKUP". **No amounts.** |
| Status | `fulfillment_groups.status`, `version` | Lane and status tag |
| Other divisions in the order | Count of other groups | "Also in this order: Store (2 items), handled separately" |
| Print status | Derived from print jobs | Small icon: printed / queued / failed / unknown (when printing is enabled) |

Lanes: **New** (pending, and accepted but not started) · **Preparing** · **Ready** · optional **Upcoming** (held/scheduled, read-only, showing the release time).

Late highlighting uses the group's prep estimate: a warning at `late_warn_percent` (80%), late at `late_alert_percent` (100%).

### 7.3 Multiple order sources, one queue
- The board query selects by **outlet and status only**. A Kitchen online order and a POS order with Kitchen items appear in the same lanes, ordered by release time. The channel is an attribute: a badge plus an optional filter (`kds_screens.show_channels`).
- A **mixed POS order** creates one Kitchen group and one Store group under one parent order. Only the Kitchen group reaches the Kitchen KDS. The Store group follows its own status (for example `completed` at the counter). POS users see the whole transaction, with each group's live status (FR-P-12).
- **Future channels** (a delivery partner, a phone-ordering service) only need an integration that calls `place_order` with `channel = 'integration'` and its `external_reference`. The KDS needs no change.

### 7.4 Real-time synchronisation without duplicates
1. **Signals carry no data.** A wake-up signal says only "something changed" (ADR-038). It can trigger a refetch, never a row.
2. **Snapshot replacement.** Each refetch returns the complete board for the screen: groups keyed by `id`, each with its `version`, plus `board_version`. The client **replaces** its state with the snapshot, keyed by group id. Receiving the same signal twice, signals out of order, or a refetch overlapping a poll cannot duplicate a ticket.
3. **Cheap no-change responses.** If `board_version` equals the client's, the server answers `not_modified`.
4. **Arrival detection.** A group id present in the new snapshot but absent before is "new": play the chime and flash the ticket. Ids seen earlier in the session are remembered, so a reconnect does not chime for old tickets.
5. **Polling every 15 s** guarantees convergence when Realtime is unavailable.
6. **Cancellations** remain on screen for 2 minutes with a red "CANCELLED" banner, so a cook notices before the ticket disappears.

### 7.5 Actions and concurrency

| Status | Buttons (capability) |
|---|---|
| pending | **Accept** (`kds.transition`) |
| accepted | **Start** (`kds.transition`); **Ready** if no item requires preparation |
| preparing | **Ready** (bump) |
| ready | **Undo** within 5 min (`kds.transition`); **Complete / Handed over** only on screens with `allow_complete` (`kds.complete`), and refused while unpaid if the outlet requires payment before handover |
| any | **Reprint ticket** (`kds.reprint`, when printing is enabled) |

- Every action sends `expected_version`.
- If another screen or a staff member changed the group first, the answer is `MAKOLA_STALE` with the current state. The KDS refetches and shows "Already updated by another screen" only when the requested status was not reached.
- A retried tap whose first attempt succeeded is therefore harmless.
- Actions are disabled while offline (§7.6). They are never queued for later, because replaying stale actions after a reconnect could undo newer work.

### 7.6 Disconnection and recovery

| State | Detection | Behaviour |
|---|---|---|
| Connected | Realtime joined, last fetch < 20 s ago | Normal |
| Degraded | Realtime down, fetches succeed | Thin amber bar "Live updates paused, refreshing every 15 s". Actions enabled. |
| Offline | A fetch fails, or `navigator.onLine` is false | Red banner: "No connection. Showing orders as of 12:41. Actions are disabled until the connection returns." Timers keep counting. Retries with backoff (2, 4, 8 … 30 s). |
| Recovered | A fetch succeeds | Full snapshot, banner cleared. A chime if new tickets arrived during the gap, and a "3 new orders arrived while offline" toast. |
| Device revoked or token invalid | `MAKOLA_DEVICE_REVOKED` | Full-screen message and a re-pair button |

### 7.7 Display hardware and browser behaviour
- **Supported browsers:** current Chromium-based browsers (Chrome, Edge, Android WebView kiosk apps) and Safari on iPad. The target is landscape screens of at least 1024 px; a TV at 1920 × 1080 is supported.
- **Kiosk setup:** Chrome `--kiosk`, Android screen pinning or a kiosk app, or iPad Guided Access. Setup steps are in §11.4.
- **Screen Wake Lock** API keeps the screen on. It requires HTTPS, which is the case in production; `localhost` also counts as secure.
- **Audio:** browsers block autoplay until a user gesture, so the KDS opens on a "Tap to start" screen that unlocks the chime (R-26).
- **Updates:** board responses include the deployed `app_version`. The page reloads itself during a quiet moment (no ticket in `pending`) when the version changes, and every night at 04:00.
- **Readability:** ticket numbers at least 28 px; item text at least 18 px; actions at least 48 px; readable at 2 m. Dark theme by default ([UI_UX §4.3](UI_UX_DESIGN_SYSTEM.md#48-kitchen-display-system-kds)).
- **Bump bars:** USB keyboards that send key presses map to shortcuts (Phase 3+).

### 7.8 Several screens and stations
- An outlet can have any number of `kds_screens`: a pass screen showing everything, and station screens showing their stations' items.
- **v1 status is per group.** Bumping on any screen moves the whole group. Station filters only change which items are listed.
- **Future per-station bumping** adds a `prep_tickets` table (group × station status) beside groups, without changing orders. It would be a new ADR when a kitchen with several stations needs it.
- A **Store pick screen** (Phase 5) is the same KDS bound to a Store outlet.

### 7.9 Working alongside the online Kitchen, the dashboard and the POS
- Staff dashboards, staff-mode KDS, paired KDS screens and the POS all use the same transition function, so their actions are serialised by the row lock and `version`.
- Each transition emits signals to the outlet topic (dashboards, staff KDS), the location topic (POS) and each paired device's topic.
- The customer tracking page polls every 20 s and shows each group's status.

### 7.10 Performance
- The board query reads groups by `(division_location_id, status, release_at)` and their items. The result is bounded: active groups plus 10 minutes of ready and 2 minutes of cancelled.
- Target: p95 board query under 100 ms, and under 2 s from a transition on one screen to the change on another.

---

## 8. Print-job lifecycle

### 8.1 Creation
- **Automatic jobs** are created by `private.route_print_jobs(event)`, called inside the order core and the transition and payment functions (§6.2).
- **Manual jobs and reprints** are created by `api.request_print` / `api.reprint`, which check `print.reprint` (staff) or `kds.reprint` (KDS device, only for kitchen tickets of its outlet). They are audited and require a reason.
- **The bridge can never create jobs.** It can only claim and report jobs for its own printers.

### 8.2 Print documents
A job's `document` is an immutable, versioned JSON snapshot built server-side from order snapshots. The bridge renders it for the printer's width and code page; it cannot change content or routing.

```json
{
  "schema_version": 1,
  "type": "kitchen_ticket",
  "banner": null,
  "header": {
    "display_number": "1042", "group_label": "1042-K", "channel": "pos",
    "source_label": "POS · Counter 1", "customer": "Ama B.",
    "method": "pickup", "scheduled_for": null, "station": "Main",
    "placed_at": "2026-12-19T18:03:12Z", "printed_for": "on_accept"
  },
  "order_note": "Extra napkins",
  "lines": [
    { "qty": "2", "name": "JOLLOF L", "modifiers": ["+ Chicken", "Mild"], "notes": "No onions" }
  ],
  "footer": { "item_count": 2, "other_groups": "Store: 2 items (separate)", "related_order": null }
}
```

| Document | Contains | Never contains |
|---|---|---|
| `kitchen_ticket` | Numbers, channel, customer first name and initial, method and time, station items with modifiers and notes, order note, "REPRINT" banner when reprinted | Prices, payment details, phone, email, address |
| `customer_receipt` | Business name, address and phone; order ref; date and time; lines with quantity and price; discounts; tax by category; fees; tip; total; payment method, with card brand and last 4 digits when known; "UNPAID" when unpaid; a tracking QR | Full card numbers, internal ids, other customers' data |
| `order_summary` / pickup slip | Number, customer name, items and counts, pickup time | Prices (configurable later) |
| `store_pick_ticket` (P5) | Store items with locations and barcodes | Prices |
| `drawer_kick` (P6) | Only the pulse command | — |

### 8.3 Claim and lease protocol (bridge)

```mermaid
sequenceDiagram
  participant BR as Bridge
  participant J as Local journal (SQLite)
  participant DB as Cloud (print_jobs)
  participant P as Printer

  BR->>DB: bridge_claim_jobs(max 5)
  Note over DB: UPDATE … WHERE id IN (SELECT … status='queued' AND printer.bridge=me<br/>AND next_attempt_at ≤ now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 5)<br/>SET status='claimed', lease_expires_at=now()+60s
  DB-->>BR: jobs + documents
  BR->>J: upsert job (claimed)
  alt journal already says printed for this job id
    BR->>DB: report printed (idempotent replay, no printing)
  else
    BR->>DB: report printing (lease extended to now()+120s)
    BR->>J: mark printing
    BR->>P: send bytes (render → write → optional status query)
    BR->>J: mark printed
    BR->>DB: report printed
  end
```

| Situation | Outcome |
|---|---|
| Lease expires while `claimed` (no bytes sent) | The cloud returns the job to `queued`; another claim may take it. Safe: nothing was printed. |
| Lease expires while `printing` (bridge crashed or lost the network mid-print) | The cloud sets `unknown`. It is **never auto-reprinted** (it may have printed). Staff see "Print status unknown for 1042-K" with **Reprint** or **Mark as printed**. |
| The report of `printed` fails (network) | The journal says printed. The bridge retries the report until it succeeds, and never prints again. If the cloud already marked the job `unknown`, a late `printed` report from the lease holder resolves it to `printed`. |
| The same job is delivered twice (claim response lost and job re-claimed after lease expiry) | The journal has no "printing" mark, so it was not printed. Printing is correct. |
| A report arrives from a non-holder | Rejected with `MAKOLA_LEASE_LOST`; the bridge discards its copy |

This is **at-most-once automatic printing with explicit ambiguity**. A job is printed automatically at most once, and the only case where the system cannot know (a crash between sending bytes and recording it) is surfaced to a person instead of being guessed (R-23).

### 8.4 States

```mermaid
stateDiagram-v2
  [*] --> queued: created (route / manual / reprint)
  queued --> claimed: bridge claims (lease)
  claimed --> queued: lease expired, nothing sent
  claimed --> printing: bridge about to send bytes
  printing --> printed: bridge confirms
  printing --> queued: retryable error before any byte was accepted
  printing --> failed: non-retryable error, or attempts exhausted
  printing --> unknown: lease expired mid-print
  unknown --> printed: late confirmation / staff "mark as printed"
  queued --> expired: expires_at passed
  queued --> cancelled: staff cancel / order cancelled before printing
  failed --> [*]
  printed --> [*]
  expired --> [*]
  cancelled --> [*]
  unknown --> [*]: staff reprint (new job) or dismiss
```

### 8.5 Retries, fallback and expiry
- **Retryable errors** (connection refused, timeout, printer offline, paper out, cover open) put the job back to `queued` with `next_attempt_at` backoff: 5 s, 15 s, 30 s, 60 s, then every 2 min, up to `max_attempts` (default 10) or `expires_at`.
- **Fallback.** After 2 failed attempts, or when the bridge reports the target printer `offline` for more than 60 s, a route with a fallback printer moves the job to the fallback (event recorded). This only happens if the job never reached `printing`.
- **Non-retryable errors** (unsupported document version, invalid printer configuration) set `failed` and raise an alert.
- **Expiry.** Jobs not printed by `expires_at` become `expired` and are not printed automatically: kitchen tickets after 2 h, receipts after 15 min. After an outage the dashboard shows "12 tickets expired while the printer was unreachable", with **Print all now** and **Dismiss**. Stale tickets never flood the kitchen silently.
- **Cancellation.** Cancelling a group cancels its still-`queued` kitchen jobs. A ticket that already printed stays printed, and the KDS shows the cancellation banner.

### 8.6 Reprints
- A reprint creates a **new** job with `reprint_of_id`, the reason and the requester, and a "REPRINT" banner on the document.
- Reprints are audited. Receipt reprints are visible in reports, as a fraud control.

### 8.7 Status visibility
- The view `group_print_status` reports, per group or order: `none` / `queued` / `printed` / `failed` / `unknown` / `expired`.
- It is shown on KDS tickets, in the Kitchen order detail, in POS order history, and on the dashboard's **Print queue** page. That page offers retry, reprint, mark as printed, cancel and the expired-job actions.
- Print status never changes fulfillment or payment status (invariant 4).

### 8.8 Duplicate prevention, layer by layer
1. Jobs are created only in the committing transaction (no "after commit" side channel to repeat).
2. The unique dedupe key per document, source, station, printer and trigger.
3. Claims use row locks with `SKIP LOCKED`, so one job is held by one bridge at a time.
4. A `printing` report must reach the cloud before any byte is sent.
5. The local journal prevents reprinting after a lost acknowledgement.
6. The `unknown` state replaces guessing.
7. Reprints are explicit, labelled and audited.

---

## 9. Failure recovery

### 9.1 Scenarios

| Failure | What happens | Recovery |
|---|---|---|
| Printer offline, out of paper, or cover open | Heartbeat reports it; banners on KDS, POS and dashboard; jobs retry with backoff, then go to the fallback printer if configured | Fix the printer; queued jobs print; expired jobs offered for manual printing |
| Bridge PC off, asleep or rebooting | Device offline after 90 s; alert; jobs stay `queued` (claimed ones return after the lease) | The service restarts automatically (WinSW restart policy, starts at boot without a logon); it claims the backlog in order; expired jobs offered manually |
| Bridge crashes mid-print | The job becomes `unknown` after the lease | Staff choose Reprint or Mark printed |
| Bridge loses the internet, LAN still up | Already-claimed jobs finish printing; reports are retried from the journal | Reports are delivered on reconnect; claims resume |
| Cloud unreachable (internet down at the location, or Supabase down) | No new orders anywhere; the KDS shows the offline banner; the bridge idles | §9.3 manual fallback; everything resumes automatically on reconnect |
| Web host (Vercel) down, Supabase up | KDS pages cannot load or refetch (they go through the web app); **printing continues** (the bridge talks to Supabase directly) | Vercel recovers, or rolls back |
| Duplicate or out-of-order realtime signals | Extra refetches only | None needed |
| KDS Wi-Fi drop or tablet sleep | Offline banner; on wake, a full snapshot | Automatic |
| Two screens act on one ticket at once | One succeeds; the other gets `MAKOLA_STALE` and refreshes | Automatic |
| Device clock wrong | No effect: elapsed times and leases use server time | — |
| Device token stolen | Revoke the device (immediate), re-pair | §5.5 |
| Bridge too old after a platform release | `MAKOLA_BRIDGE_UPGRADE_REQUIRED`: finishes claimed work, alerts | Install the new signed version |

### 9.2 Restart behaviour of the bridge
On start, the bridge:
1. opens the journal;
2. re-sends any unreported `printed` or `failed` results;
3. reports `unknown` for journal entries stuck in `printing`;
4. reconnects Realtime;
5. sends a heartbeat;
6. claims jobs.

It never prints anything from the journal without a fresh claim.

### 9.3 Internet outage policy and manual fallback (ADR-039)
- **Honest statement:** ordering, KDS updates and new print jobs depend on the cloud. During an outage at the location:
  - the POS cannot submit orders (it keeps the cart and shows its offline banner, FR-P-15);
  - online customers cannot order from that location if the cloud itself is down;
  - online orders placed before the outage are already on the KDS and printed, or queued in the cloud.
- **Manual fallback runbook** (part of launch gate G-10):
  1. Switch to paper order pads (numbered, kept at the counter).
  2. Take cash or card on the standalone terminal.
  3. Call out orders to the kitchen.
  4. After the connection returns, enter each paper order in the POS with the note "Entered after outage" (so sales, stock and tax are complete). Kitchen staff bump them straight to `completed`.
  5. Review the "expired while offline" print jobs and dismiss or print them.
- **Recommended mitigation:** an internet connection with automatic LTE/5G failover at the location (Q-20). It keeps the whole system working through most local outages at low cost.

---

## 10. Security

| Threat | Control |
|---|---|
| A fake device or impersonated bridge | Pairing needs a short-lived code created by a manager with `devices.manage` + MFA. Tokens carry 256 bits of randomness and are hash-stored. Every device call is checked, scoped to the device's location or outlet, and limited by its capabilities. |
| Device token theft | KDS: httpOnly, Secure, `SameSite=Strict`, `Path=/kds` cookie on the admin host; never visible to JavaScript. Bridge: DPAPI-encrypted file with an NTFS ACL (service account and Administrators only). 30-day rotation; immediate revocation; `last_ip_hash` change surfaced on the Devices page. |
| Pairing-code guessing | 31⁸ ≈ 8.5 × 10¹¹ combinations, 10-minute validity, 5 attempts per code, rate limit per IP hash |
| Forged or tampered print jobs | Jobs are created only by database functions under the order core or a permission check. Documents are built server-side. The bridge cannot create jobs or report on jobs it does not hold. |
| Exposure of the Supabase secret key | The bridge and KDS use only the **publishable** key plus the device token. The secret key exists only in `packages/database/src/admin.ts` on the server. |
| Excess data on local disks | Kitchen tickets carry no prices, payments or contact details. Receipts carry card brand and last 4 digits only. The journal deletes documents once printed and keeps metadata for 7 days. Logs scrub names and phones. Nothing is written to temporary folders. |
| Data exposure through device functions | Minimal projections: the bridge receives only documents for its claimed jobs; the KDS receives first name and initial, items, times and payment status, with no phone, email, address or amounts. Devices have no table access at all. |
| The bridge abused as a network pivot | Printer hosts are limited to private ranges, checked server-side and again in the bridge. The bridge never accepts inbound connections except its loopback status page, which shows no customer data and requires a local token for its one action (test print). |
| Malicious updates | Releases are code-signed. The bridge (later, auto-update) verifies the Authenticode signature and the SHA-256 from a manifest signed with the release key before installing. |
| Local privilege | The service runs as a virtual service account (`NT SERVICE\MakolaBridge`), not as LocalSystem, with write access only to `C:\ProgramData\Makola\Bridge`. |
| LAN attackers printing directly to 9100 | Outside the platform's control (printers accept raw jobs from the LAN by design). Recommendation: put printers and the bridge on a staff VLAN or a separate SSID, away from guest Wi-Fi. |
| Card data | Never handled. Card terminals (Phase 6) talk to their own cloud. The bridge never sees payment data beyond what a receipt prints. |

All realtime traffic carries **no data** (ADR-038). Staff dashboards use private, RLS-authorized channels. Their access token comes from a same-origin endpoint, and the refresh token is never readable by JavaScript ([SECURITY §7](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security)).

---

## 11. Installation and configuration

### 11.1 Prerequisites at the location
- **PC:** Windows 10/11 64-bit (or Windows Server 2019+). On the same LAN as the printers, on wired Ethernet if possible, and set never to sleep. A small dedicated mini PC is recommended over a personal or shared PC (Q-15, R-28).
- **Printers:** ESC/POS-compatible (Epson TM series and compatibles). Network printers with a DHCP reservation; USB printers with the vendor driver installed.
- **Network:** outbound 443 open (§4.4).

### 11.2 Bridge installation (pilot and production)
1. In admin. → Devices, **Add device → Local Bridge**. Note the pairing code.
2. On the PC, run the signed `MakolaBridge-x.y.z.msi` as an administrator. The pilot may use a scripted install by the engineer.
3. Enter the pairing code when prompted (or run `makola-bridge pair <code>`). The service starts, and its status page at `http://127.0.0.1:47613` shows **Connected**.
4. In admin. → Printers, **Add printer**: choose the bridge, then the connection. USB printers appear in a list reported by the bridge.
5. Run a **test print**.
6. In admin. → Print routes, create the routes (§6.3). Check that the validator shows no warnings.

Files:
- `C:\ProgramData\Makola\Bridge\config.json`: environment, log level, status port. No secrets.
- `token.dat`: DPAPI-encrypted, ACL-protected.
- `journal.db`, `logs\`.

### 11.3 Updates, re-pairing and removal
- **MVP:** manual updates. Download the signed installer from admin. → Devices, then run it; the service stops after finishing in-flight jobs. Signed automatic updates come later.
- **Re-pairing:** `makola-bridge pair <new code>`, after the old device is revoked or a new code is issued.
- **Uninstall:** stops the service and deletes the token and journal. The device must also be revoked in the dashboard.

### 11.4 KDS screen setup
1. In admin. → Devices, **Add device → Kitchen display**: choose the outlet and the screen configuration.
2. On the screen, open `https://admin.makolamarketplace.com/kds` and enter or scan the code.
3. Enable kiosk mode (Chrome `--kiosk`, Android pinning, iPad Guided Access). Disable OS sleep, or rely on Wake Lock while the page is open.
4. Tap **Start** to enable sound.

---

## 12. Development and production deployment

### 12.1 Repository layout

```
apps/bridge/              Local Bridge service (Node, TypeScript)
  src/cloud/              RPC client, Realtime wake-up, heartbeat, rotation
  src/jobs/               claim loop, journal (SQLite), dispatcher, retry reporting
  src/printers/           network-raw adapter, windows-spooler adapter (koffi), mock adapter
  src/platform/           secret store (DPAPI), service integration
  src/status/             loopback status page
packages/print/           print-document zod schemas, ESC/POS renderer, HTML preview renderer (shared with apps/web)
```

Dependency rules: `apps/bridge → print, domain, config` (never `database/admin`, never `ui`). Its RPC types are generated from the same Supabase schema as the web app. ADR-002 is amended: Turborepo is still optional, and pnpm filters build each app.

### 12.2 Local development
- `pnpm db:start` → `pnpm bridge:dev`. The bridge runs against local Supabase with the **mock printer** adapter: rendered tickets appear as text and as HTML previews in `.bridge-out/`, and the console shows the lifecycle.
- `pnpm bridge:printer-emulator` starts a local TCP 9100 server that captures ESC/POS bytes. It can simulate paper-out, offline and slow printing, for integration tests.
- Pairing in development: create a device in `admin.localtest.me:3000` → `pnpm bridge:dev pair <code>`.
- **KDS in development:** `http://admin.localhost:3000/kds` (pairing); screens are set up under `/devices` (ADR-059, ADR-091). Tablets on the LAN use the tunnel option in [DOMAIN_AND_ENVIRONMENT_SETUP.md §3.7](DOMAIN_AND_ENVIRONMENT_SETUP.md#37-optional-lan-devices-tablets-for-poskds-testing), because Wake Lock and secure cookies need HTTPS on non-localhost hosts.

### 12.3 Testing
| Level | Coverage |
|---|---|
| Unit (Vitest) | Renderer snapshots per document type and paper width; retry and backoff; journal state transitions |
| Database (pgTAP) | Route evaluation and dedupe; claim with `SKIP LOCKED`; lease expiry → queued/unknown; expiry; capability and scope checks; revocation; pairing limits; KDS projections contain no forbidden fields |
| Integration | Bridge + local Supabase + emulator: end-to-end tickets; kill the process mid-print → `unknown`; drop the network after printing → no reprint; 2 bridges → no double claim |
| Soak (launch gate G-9) | 500 jobs with injected failures: **0 duplicate automatic prints, 0 lost jobs**, every ambiguity surfaced as `unknown` |
| KDS (Playwright) | Two screens and a dashboard on the same outlet: concurrency, offline banner, recovery, no duplicates under a signal storm, mixed-order filtering |

### 12.4 Release and environments
- **Pipeline:** CI builds the bundle, packages the MSI, signs it (code-signing certificate, R-25) and publishes it to a release channel (`staging`, `production`) with a signed manifest.
- **Environments:** staging bridges pair with staging Supabase, production bridges with production. The Supabase URL and publishable key of each channel are built into the release. `config.json` may override them for development only.
- **Compatibility:** `min_bridge_version` in `platform_settings` enforces it. A database change used by the bridge follows expand → migrate → contract, like the web app.
- **KDS deployment:** the KDS ships with the web app on Vercel, and screens reload themselves on version change (§7.7).

---

## 13. Future: more locations and more hardware

### 13.1 Multiple locations (ADR-024)
Each location has its own:
- outlets, prep stations and KDS screens;
- bridges, printers and routes;
- order counters and `order_prefix`;
- tax rates.

Devices and printers belong to one location. Staff assignments can be scoped to a location. Dashboards and reports filter by location. The online storefront asks the customer to choose a location when there is more than one. Nothing in this document assumes a single location.

### 13.2 More hardware

| Hardware | Plan |
|---|---|
| Cash drawer | Opened by the receipt printer's drawer port: a `drawer_kick` job created by `record_counter_payment` (cash) for the terminal's route, or by a permissioned, audited "No sale". Phase 6. |
| Barcode scanners | USB HID keyboard-wedge scanners type into the POS page, so no bridge is needed. Built in the till's Checkout (ADR-096): 8 to 14 digits, then Enter, which the scanner must send. |
| Weighing scales | For weighted Store items. The options are WebSerial on the POS browser (Chromium only) or a bridge-relayed reading. Decided at Phase 4 (the cloud round-trip latency of a relay must be measured). |
| Label printers (Store) | A ZPL adapter in the bridge; `document_type = 'shelf_label'`. Phase 5+. |
| Customer-facing display | A `customer_display` device paired to a POS terminal, showing the cart through data-free signals plus a projection. Phase 6. |
| Card terminals | Stripe Terminal (or equivalent) connects device ↔ provider cloud ↔ our server. Not through the bridge. Phase 6. |
| Bump bars | Keyboard input on KDS screens. Phase 3+. |
| Cloud-direct printers | `printers.delivery = 'cloudprnt' / 'epson_sdp'`, served by a web route that authenticates the printer (§3.3) |
| Redundancy | Several bridges per location, each driving different printers. Failover means reassigning a printer to another bridge (one click). Two bridges driving one printer is not supported. |

### 13.3 What a genuine offline mode would require (not planned)
- A local order store on the location network.
- Locally reserved order-number ranges.
- Local pricing with catalogue snapshots.
- A local KDS feed.
- Conflict-free sync of orders, payments and stock after reconnection.
- Re-validation rules for prices or availability that changed meanwhile.
- A security review of local data.

This is a substantial separate product (ADR-003 exit path, M6.7). It is evaluated only if outages prove frequent despite LTE failover.

**Update 2026-12-20:** the owner has asked for exactly this. The evaluation and the design are in [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) (ADR-044 to ADR-046, approved 2026-12-20, built after K1). Under that design:
- the bridge keeps its protocol, but calls the Local Operations Server instead of the cloud, and may run on its Linux host (§11 of that document);
- KDS screens load from the location's own host;
- print jobs for online orders are created when the order is handed over to the location.

---

## 14. Interfaces for review

All functions raise `P0001` with a `MAKOLA_*` code in `HINT`. Device functions read the token from `x-makola-device-token`.

| Function | Input | Output | Errors |
|---|---|---|---|
| `api.create_device` | `kind, location_id, division_location_id?, name, capabilities[]?` | `{device_id, pairing_code, expires_at}` | `MAKOLA_FORBIDDEN`, `MAKOLA_INVALID_SCOPE` |
| `api.device_pair` | `code, platform_info {os, app, app_version, hostname_hash}` | `{device_id, kind, token, signal_topic, config, supabase_realtime_topic}` | `MAKOLA_PAIRING_CODE_INVALID`, `MAKOLA_RATE_LIMITED` |
| `api.device_heartbeat` | `{protocol, app_version, uptime_s, queue_depth, printers: [{printer_id \| local_name, status, detail}]}` | `{server_now, config_version, rotate_due, min_version, config?}` | `MAKOLA_DEVICE_REVOKED`, `MAKOLA_DEVICE_UNAUTHORIZED`, `MAKOLA_BRIDGE_UPGRADE_REQUIRED` |
| `api.device_rotate_token` | — | `{token, signal_topic}` | as above |
| `api.bridge_claim_jobs` | `{protocol, max ≤ 10}` | `{server_now, jobs: [{id, printer_id, document_type, document, copies, attempt, lease_expires_at}]}` | as above |
| `api.bridge_report_job` | `{job_id, status: printing\|printed\|failed, retryable?, error_code?, error_detail?}` | `{status, lease_expires_at?}` | `MAKOLA_LEASE_LOST`, `MAKOLA_JOB_NOT_FOUND` |
| `api.kds_board` | `{screen_id?, known_board_version?}`. A device uses its own screen. | `{server_now, app_version, board_version, not_modified?, screen, groups: [projection §7.2]}` | `MAKOLA_DEVICE_*`, `MAKOLA_FORBIDDEN` |
| `api.kds_transition` | `{group_id, to_status, expected_version}` | `{group_id, status, version}` | `MAKOLA_STALE {status, version}`, `MAKOLA_TRANSITION_NOT_ALLOWED`, `MAKOLA_PAYMENT_REQUIRED`, `MAKOLA_UNDO_WINDOW_PASSED` |
| `api.reprint` / `api.request_print` | `{job_id \| source, printer_id?, reason}` | `{job_id}` | `MAKOLA_FORBIDDEN`, `MAKOLA_NO_ROUTE` |

**Print document schema v1:** the zod schemas in `packages/print/src/schema/v1.ts` follow §8.2. Adding optional fields is a minor change. Anything else means `schema_version: 2`, which the server sends only to bridges reporting support for it.

**Bridge local configuration** (`config.json`): `environment`, `log_level`, `status_port` (default 47613), `printer_scan_interval_s` (30), `journal_retention_days` (7), and development-only overrides for the API URL and key.

---

## 15. Hardware spike and approval checklist

### 15.1 Spike (time-boxed to 3–4 days, after Q-15 is answered)

| # | Question | Pass criterion |
|---|---|---|
| S-1 | Network ESC/POS printing and status on the owner's kitchen printer | 100 tickets printed; paper-out and cover-open detected through `DLE EOT` (or the limitation documented) |
| S-2 | USB printing through the Windows spooler (RAW) from a Node service via koffi | A ticket prints from the service account with no user logged in |
| S-3 | `node:sqlite` stability under the service (or switch to better-sqlite3) | 10,000 journal writes; crash-safe on forced kill |
| S-4 | DPAPI token storage under a virtual service account | The token survives a reboot; unreadable from another standard user |
| S-5 | Service lifecycle (WinSW): start at boot, restart on crash, clean stop finishing in-flight jobs | All three observed |
| S-6 | Realtime wake-up latency and reconnection on the location's network | Median signal-to-claim < 1.5 s; reconnect after a 5-minute outage without intervention |
| S-7 | Code-signing path (certificate type, SmartScreen behaviour) | A signed MSI installs without "unknown publisher" |

If S-2 or S-4 fails for Node, switch to the .NET fallback (§3.1 option B). The cloud interfaces in §14 are unchanged.

### 15.2 Owner decisions needed before the bridge is built
- [ ] Approve ADR-029 (Local Bridge, Node service on Windows). ADR-031 (POS terminals as registered devices) was approved on 2026-12-21.
- [ ] Q-15: printer makes and models, connections (USB or Ethernet), and which PC can host the bridge.
- [ ] Q-16: is printing required for the Kitchen launch (K1) or can it follow (Phase 3b)?
- [ ] Q-17: KDS hardware (tablet, TV, or all-in-one) and number of screens or stations.
- [ ] Q-18: print triggers (kitchen ticket on accept or on release; receipt on payment or on submit; a pickup slip for online orders?).
- [ ] Q-20: internet failover at the location.
