# Security and Permissions

> Status: **Phase 0 specification, version 2** (2026-12-19, after the architecture review and the owner's decisions).
>
> Related:
> - [DATABASE_DESIGN.md §14 RLS](DATABASE_DESIGN.md#14-row-level-security-strategy)
> - [DOMAIN_AND_ENVIRONMENT_SETUP.md](DOMAIN_AND_ENVIRONMENT_SETUP.md)
> - [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-devices-adr-027-adr-056)
> - ADR-012, ADR-013, ADR-027, ADR-031, ADR-036, ADR-038, ADR-040, ADR-042, ADR-044, ADR-047

## 1. Principles

1. **Defence in depth, with the database as the last line.** UI gating is a convenience. Server Actions verify. RLS and `api.*` functions enforce. A missed check in one layer must not become a breach.
2. **Never trust the browser or a device** for prices, totals, discounts, permissions, the actor's identity, the division, the location or the channel.
3. **Least privilege.** Each role gets exactly the permissions its job needs, scoped to outlets. Each device gets only the capabilities its kind needs.
4. **Separate identities for separate audiences.**
   - Customers, staff and devices are three kinds of principal, with separate accounts, cookies and hosts (ADR-040, ADR-042).
   - The secret key never leaves the server. It is used by a small, named set of functions in `@makola/database/admin`, never as a general client.
5. **Everything sensitive is audited:**
   - catalogue, price, settings, staff and role changes;
   - device pairing and revocation;
   - printer and route changes;
   - reprints, refunds, cutoff overrides;
   - cancellations after acceptance.
6. **Fail closed.** Missing configuration, an unreadable session, an unknown host or an unknown device results in denial, not fallback.

## 2. Identity model

| Question | Answered by |
|---|---|
| **Authentication:** who is it? | A **customer** or **staff** Supabase Auth session (JWT `sub`, `aal`, `amr`, `session_id`, `app_metadata.account_type`), read on the server with `supabase.auth.getClaims()`, which validates the JWT signature. Never trust an unverified `getSession()` result. Or a **device** token (ADR-027). |
| **Authorization:** what may they do? | Staff: permissions via `staff_role_assignments` → `role_permissions`, evaluated by `private.my_outlets()` / `my_locations()` / `has_permission()`. Devices: capabilities on the device row. |
| **Scope:** which divisions and locations? | Staff: assignment `division_id` and `location_id` (NULL = all), expanded to outlets. Devices: their location, or their outlet for KDS displays. |
| **Operational context:** which app and workflow? | Host resolved by `proxy.ts` → app (`landing`, `kitchen`, `store`, `pos`, `admin`). Each app's server code passes its context explicitly, for example the Kitchen storefront always uses the Kitchen outlet. Context never comes from a query parameter or the request body. |

### 2.1 Account separation (ADR-040)

| | Customer account | Staff account |
|---|---|---|
| Created by | Self sign-up on a customer site, or guest checkout claiming | Invitation only, server-side with the secret key |
| Signs in with | Email + password (or magic link) | **Username + password** (owner decision) + TOTP for privileged roles |
| Auth email | The customer's real email | Synthetic, non-deliverable: `{staff_member_id}@staff-login.makolamarketplace.com` |
| `app_metadata.account_type` | `customer` (or absent, treated as customer) | `staff` (set only by the server) |
| Where it works | `kitchen.`, `store.` (one shared session) | Every staff application: `admin.` (all management modules) and `pos.`, and after Phase L the location's own staff hosts. **One sign-in**; switching applications uses a secure handoff (§12, ADR-047) |
| Password reset | Self-service by email | By the admin: temporary password + `must_change_password` (ADR-073) |
| Linked rows | `customers.auth_user_id` (trigger: must not be staff) | `staff_members.auth_user_id` (trigger: must be staff) |

- A real person who works at Makola and also orders food has two accounts: a personal customer account (their email) and a staff account (their username). The two never interact.
- Staff sign-in forms reject customer accounts, and customer sign-in forms reject staff accounts. Both give a uniform error that does not reveal whether the account exists.
- The database repeats the rule: `my_outlets()` returns nothing unless the JWT's `account_type` is `staff`.

## 3. Permission catalogue

Keys use `module.action[.qualifier]`. **MFA** marks permissions that count only in an `aal2` session. **Scope**:
- **outlet:** evaluated per division-location;
- **location:** evaluated per location, granted only by assignments with no division scope.

| Key | Description | Scope | MFA |
|---|---|---|---|
| `catalogue.view` | View products, offerings and prices (including drafts) for the division | outlet | |
| `catalogue.edit` | Create and edit offerings, categories, modifiers and images in the division | outlet | |
| `catalogue.availability` | Toggle an offering's availability ("86") at an outlet | outlet | |
| `catalogue.price` | Set offering and modifier prices (division default or location override) | outlet | ✔ |
| `catalogue.shared.edit` | Edit the identity of a product offered by more than one division | outlet | ✔ |
| `catalogue.archive` | Archive offerings and products | outlet | ✔ |
| `orders.view` | View fulfillment groups and items for the outlet, with order headers through `api.division_orders` | outlet | |
| `orders.view.all` | View whole transactions (every group, totals, payments) at a location | location | |
| `orders.fulfill` | Accept, start, mark ready, undo, complete groups; change pickup time or contact phone before ready | outlet | |
| `orders.cancel` | Cancel pending or held groups | outlet | |
| `orders.cancel.after_accept` | Cancel accepted, preparing or ready groups | outlet | ✔ |
| `orders.pause_online` | Pause and reopen online ordering at the outlet; the till keeps selling (ADR-069) | outlet | |
| `admin.access` | Enter the back-office application (`admin.`). Each module and route still needs its own permission (ADR-047) | outlet | |
| `pos.access` | Enter the POS application (`pos.`) | outlet | |
| `pos.order.create` | Submit POS orders containing items of the outlet | outlet | |
| `pos.order.override_cutoff` | Place a POS order after the last-order cutoff | outlet | |
| `pos.payment.record` | Record that an order was paid at the counter (cash with change, or card-present, full amount). P1. Also shows the till's Checkout side (ADR-096). Split tender and drawer linkage: Phase 6. | outlet | |
| `pos.order.void_unpaid` | Void an unpaid POS order (supervisor) | outlet | |
| `customers.view` | Look up customers and their history. Since ADR-072 it lists every customer (any outlet); the order history shown is still only the outlets where the caller has `orders.view`. Without `customers.manage` the list is a search only: 3 characters or more, the first 50 matches, no paging (ADR-145) | outlet | |
| `customers.create` | Create customers (POS) | outlet | |
| `customers.manage` | Edit, merge, block customers; write and remove staff notes (ADR-072). A block stops online orders only | outlet | ✔ |
| `inventory.view` / `inventory.receive` / `inventory.adjust` | Stock, its history and suppliers / receive a delivery with its invoice (no MFA, ADR-060, ADR-112), add and change suppliers (ADR-110) / waste, corrections, counts, the low-stock line (ADR-080), taking a delivery back, and moving stock out of the outlet and undoing it (ADR-119) | outlet | / / ✔ |
| `inventory.tablet_receive` / `inventory.tablet_count` | At the stock tablet only (ADR-156): receive a delivery / count stock. They open no page and count only inside the tablet's own calls | outlet | |
| `inventory.pay` | See what suppliers are owed, enter an invoice's number, total and costs, record and remove payments, pay several invoices at once on the Pay run (ADR-112, ADR-134). Division managers and the admin | outlet | ✔ |
| `inventory.order` | Write, change, cancel and close purchase orders, and see their costs (ADR-115). Division managers and the admin | outlet | ✔ |
| `payments.view` | View payment details | outlet | |
| `payments.refund` | Issue refunds (item-level or amount) | outlet | ✔ |
| `reports.view` | Sales and operational reports for the outlet (Admin → Reports, `api.sales_report`, and `api.sales_report_together` and `api.sales_hours_together`, which need it at every outlet; ADR-078, ADR-093, ADR-120) | outlet | |
| `promotions.view` | See offers, promo codes, menu banners and the rewards settings (ADR-079) | outlet | |
| `promotions.manage` | Create, change, switch off and archive offers, codes and banners; upload banner photos; change the rewards programme (since ADR-135 only with `promotions.manage` in every active division, as the programme is the whole business's). Every change is audited (ADR-079) | outlet | ✔ |
| `settings.view` / `settings.edit` | Outlet settings, hours, fees, prep stations | outlet | / ✔ |
| `staff.view` | View staff within scope | outlet | |
| `staff.manage` | Invite, suspend, reset passwords, assign roles. Since ADR-073 it counts only when held everywhere (all divisions and locations): only the admin manages staff | outlet | ✔ |
| `devices.view` | Read devices, health and print status at a location. Needed by the two below; by itself it opens no page (ADR-091) | location | |
| `devices.manage` | Create and pair devices, issue codes, rotate and revoke tokens, configure KDS screens. Registering a shop server (`api.create_site`) also needs the platform admin (ADR-145) | location | ✔ |
| `displays.manage` | Add, pair, set up, revoke and delete the displays of an outlet (the Kitchen's, or the Store's packing displays, ADR-095); hide tickets from them (ADR-064) | outlet | ✔ |
| `print.view` | View printers, routes and the print queue | location | |
| `assets.view` | See a location's assets, their history, service and room checks (ADR-108) | location | |
| `assets.edit` | Add and change assets, photos and papers, categories, places and suppliers (one list with stock's, ADR-110); log repairs and services | location | |
| `assets.move` | Move assets to another place, division or person, whole or in part | location | |
| `assets.check` | Check a room by scanning its labels (A3) | location | |
| `assets.costs` | See and enter purchase prices, estimated values, repair costs and amounts received; open receipts and invoices. Sensitive | location | |
| `assets.retire` | Retire an asset (sold, given away, scrapped, lost, stolen) and bring one back. Sensitive | location | ✔ |
| `print.configure` | Add or edit printers and print routes; test prints | location | ✔ |
| `print.reprint` | Reprint or manually print documents for orders the caller may view | outlet | |
| `audit.view` | View the audit log: the admin only since ADR-080 (`api.audit_log`) | platform | ✔ |
| `finance.manage` | Finance: see takings, deposits and refunds of every division, record deposits and counter refunds; the admin only (ADR-113, `private.require_finance`) | platform | ✔ |
| `platform.manage` | Divisions, locations, outlets, tax categories and rates, platform settings | platform | ✔ |

- **Application entry permissions** (`admin.access`, `pos.access`) only open an application's shell. They never imply any module. Holding Kitchen permissions does not give `admin.access`, `pos.access` or any Store permission (ADR-047).
- **Approvable permissions** (column `approvable`, ADR-047): `orders.cancel.after_accept`, `pos.order.override_cutoff`, `pos.order.void_unpaid`, `payments.refund`, and future discount overrides. For one action they can be satisfied by a manager's approval (§12.6).
- New modules add their own keys in their migration, for example `procurement.view`, `procurement.order.create`, `procurement.order.approve`, `receiving.record`. They are defined when those modules are specified (Q-33). The asset module's keys are `assets.*` (ADR-108); maintenance uses them too, with no keys of its own.
- The catalogue is seeded by migration. Adding a key is a migration, with its `label`, `needs` and `apps` (ADR-082).
- A pgTAP test checks that every key referenced in `api.*` function bodies exists. A Vitest test checks that the TypeScript `PermissionKey` union (generated) matches.

### 3.1 Device capabilities (not permissions)
`kds.view`, `kds.transition`, `kds.complete`, `kds.reprint`, `print.receive`, `pos.station`, `stock.station`, `display.view`. They are granted per device by staff with `devices.manage`, limited by the device kind (ADR-027).

## 4. Roles (system)

| Role | Scope | Permissions (summary) |
|---|---|---|
| `platform_admin` | platform | Everything, all divisions and locations (MFA required) |
| `location_manager` | platform-scope role assigned to one location | `orders.view.all`, `devices.*`, `print.*`, `reports.view`, all `assets.*` (ADR-108) for the location (`audit.view` removed by ADR-080) |
| `division_manager` | division | All `catalogue.*`, `orders.*` except `orders.view.all`, `customers.*`, `inventory.*`, `payments.*`, `reports.view`, `promotions.*` (ADR-079), `settings.*`, `staff.view` (not `staff.manage` since ADR-073), `print.reprint` for the division's outlets; `devices.view` and `print.view` for their locations; `displays.manage` for the division's outlets (ADR-064); the till as a POS supervisor of the division, `pos.*`, with `customers.create` (ADR-087); `assets.*` except `assets.retire` for their locations (ADR-108). `audit.view` removed by ADR-080 |
| `division_staff` (e.g. Kitchen staff) | division | `catalogue.view`, `catalogue.availability`, `orders.view`, `orders.fulfill`, `orders.cancel`, `orders.pause_online` (ADR-069), `customers.view`, `promotions.view` (ADR-079), `print.reprint`; `assets.view`, `assets.move` and `assets.check` for their locations (ADR-108); `inventory.tablet_receive` and `inventory.tablet_count` (ADR-156) |
| `cashier` | division (assign for each division the cashier may sell) | `pos.access`, `pos.order.create`, `pos.payment.record`, `customers.view`, `customers.create`, `orders.view`, `print.reprint` |
| `pos_supervisor` | platform (location-scoped) or division | cashier + `orders.view.all` (platform scope only), `pos.order.override_cutoff`, `pos.order.void_unpaid`, `orders.cancel` |
| `viewer` | division | `catalogue.view`, `orders.view`, `reports.view`, `promotions.view`, `assets.view` (ADR-108) |

**Application entry (ADR-047):**
- `admin.access` is added to `platform_admin`, `location_manager`, `division_manager`, `division_staff` (for the staff-mode KDS) and `viewer`.
- `pos.access` stays with `cashier` and `pos_supervisor`.
- A plain cashier therefore cannot open `admin.`, and Kitchen staff cannot open `pos.`, unless they are given a role or an individual grant that includes it.
- **Individual grants** (`staff_permission_grants`, §12.5) add single permissions to one employee within a scope, optionally until a date, under the same guard rules as role assignments.

Examples:
- A **Kitchen cashier** holds `cashier@kitchen`. They can sell Kitchen items on the POS. Store items show as unavailable to them, and `place_order` rejects any Store line.
- A **unified cashier** holds `cashier@kitchen` and `cashier@store`, and so sees whole mixed transactions (§5.1).
- A **Kitchen manager** holds `division_manager@kitchen` and has **no** Store permissions. They cannot see Store items or the Store's share of mixed orders.

How scopes combine (migration 0003, verified by the pgTAP matrix in `supabase/tests/database/02_access.test.sql`):
- An assignment covers every outlet matching both its division and location scope. A location-scope permission held through a division-scoped assignment covers the locations where that division operates. So a Kitchen manager's `devices.view` and `print.view` cover the Kitchen's locations.
- **Cross-division permissions** (`orders.view.all`, `platform.manage`; `permissions.cross_division`) count only from assignments without a division. `pos_supervisor` is the one role with scope `any`. Assigned to a division, it gets the supervisor actions for that division without whole-transaction access. Assigned to a location, it also sees whole transactions there.
- **Division-wide writes** (an offering's fields, a division default price) need the permission at every active outlet of the division. Outlet writes (availability, a location price override) need it at that outlet (DATABASE_DESIGN §4.2).
- A customer JWT, a staff JWT without `account_type = staff`, a suspended or invited staff member, a revoked assignment, a signed-out session and a session older than 12 hours all get an empty set.

**Custom roles (ADR-082).** The admin makes roles in Admin → Roles and permissions (`roles.is_system = false`; `api.save_role`, `api.archive_role`). They are given like the ready-made ones, in any division or all of them (never one division when they hold a permission that covers every division). They cannot hold `staff.manage`, `platform.manage`, `audit.view` or `finance.manage` (`permissions.admin_only`; not given as extra permissions either). Changes are audited (`role.created`, `role.updated`, `role.archived`) and count at once.

**Every permission comes with its screen (ADR-082).** `permissions.needs` and `permissions.apps` say what a permission is useless without. Saving a role or giving an extra permission adds what is missing, and removing the extra permission removes what came with it (`staff_permission_grants.added_with`).

Guard rules, enforced in the staff API (ADR-073: `api.assign_staff_role`, `api.revoke_staff_role`, `api.set_staff_status` and the rest):
- Only the admin changes staff: `staff.manage` held everywhere, with MFA (`private.require_staff_admin`). Division managers see their outlets' staff (`staff.view`) and change nothing.
- Nobody can change their own access, nor a custom role they have themselves.
- The last active `platform_admin` cannot be revoked or suspended.
- Suspending a staff member also revokes their refresh tokens via `auth.admin.signOut(user, 'global')` through the server.

## 5. Customer data protection and order visibility

- A customer sees only their own `customers` row, addresses and orders (RLS on `auth.uid()`).
- **Guests** get a 256-bit random token at order placement. Only its SHA-256 is stored. `api.get_order_by_token` returns a minimal projection: status per group, items, totals and pickup information. It never returns email, phone or address beyond what the guest entered. Tokens are rate-limited per IP.
- **Guest order pages** (M2.4): after placing an order, the browser keeps `{order_ref, token}` for its last five guest orders in the host-only HttpOnly cookie `mk-orders` on the main site (ADR-085; `kitchen.` and `store.` redirect there), so the confirmation URL (`/orders/<ref>`) carries no token; another browser gets 404. The emailed tracking link `/track/<token>` is a capability for that one order (not a session); the page sends `Referrer-Policy: no-referrer` and is never indexed. Customers cancel only through `api.cancel_my_order` (owner) or `api.cancel_order_by_token`, inside the outlet's window and only while unpaid. **Not built yet:** the per-IP rate limit on token lookups (R-38, M3.8).
- Customers cannot modify orders after placement. They can cancel within the window (`api.cancel_order`, while every group is `pending`/`held` and nothing is paid), or place an add-on order (ADR-034).
- **POS customer lookup** (`api.pos_find_customers`, ADR-058, ADR-151):
  - requires `customers.view` at the till's location and an unlocked till;
  - the database answers from 2 characters of a name or an email's start, or the last 4 digits of a number (any part of it from 7); the till asks from 3 characters or 4 digits;
  - returns at most 8 customers. The list, on both sides of the till, shows part of each number or email (`(713) •••-0123`) until one is picked. That is on the screen only: the answer holds the whole number and email, which `customers.view` allows;
  - **not built:** a limit per staff member (30 a minute was planned).
- **The global cart** (ADR-049) is an HttpOnly parent-domain cookie holding only ids and quantities. Prices are never read from it: `GET /api/cart` prices it from the catalogue through RLS, `POST /api/cart` validates each new line and requires `x-makola-client: web` and a same-origin `Origin` (403 otherwise), and staff hosts answer 404. Malformed cookies are dropped.
- **Data minimisation:** no dates of birth or government ids. Payment card data never touches Makola servers (Stripe Elements / terminal SDK).
- **Error reports and logs** (ADR-048): Sentry receives no cookies, request headers, bodies or user objects, no query strings or fragments (auth links, handoff and guest-tracking secrets), and masked email addresses and opaque path tokens (`lib/observability/sentry-options.ts`, unit-tested). Deploy workflows never dump the database into CI artifacts.
- **Customers in Admin (ADR-072):** staff notes are read and written only through the API (no table grant), so customers never see them. Blocking is enforced in the database on every online order, including a guest checkout with a blocked customer's email. Guest orders join an account only when the account's email is **confirmed** (email confirmation is on in staging and production; R-56), so nobody can claim someone else's guest orders by signing up with their address.
- **Customers → Export (ADR-126)** is a manager's: the action reads the list with the caller's session and refuses unless it reports `customers.manage`; staff who only view customers have no button. The file holds names, emails and phone numbers. Every export, this one included, is written to the audit log first (`api.note_export`, ADR-126 §3), and the database refuses a list the caller cannot read.
- **Deletion requests:** `api.anonymise_customer` replaces PII on `customers` and order contact snapshots with placeholders and keeps financial totals. Phase 3; needs owner sign-off on the retention policy (Q-11).
- **Staff ids are not readable through the Data API (0058, ADR-081).** A staff id is half of a staff login address (§8). Column grants hide `offering_prices.created_by` from everyone, and `orders.assisted_by_staff_id`, `order_events.actor_id` and `payments.collected_by_staff_id` from signed-in customers. pgTAP `25_launch_readiness` and `30_first_admin_hardening` check the column privileges.
- **Retention jobs (pg_cron).** Finished emails (sent, failed, withdrawn) are deleted 90 days after they were created; the order keeps everything the business needs (0059). Customer sign-in, sign-up and reset attempts are deleted after one day (0049), staff sign-in attempts after 30 days (0010), pairing failures after a day (0059), order idempotency records after 7 days and scheduled-job history after 7 days (0058). Orders, payments and the audit log are never purged.

### 5.1 Who sees what of an order (ADR-036)

| Viewer | Sees |
|---|---|
| The customer | The whole order |
| Division staff (`orders.view` for an outlet) | Their outlet's groups and items, with **allocated** amounts; the order header (number, channel, customer name, contact phone, payment status); the count of other divisions' items. Not other divisions' items or totals. |
| KDS device | Its outlet's groups: first name and initial, items, times, method, payment status. No phone, email, address or amounts. |
| Cashiers with `pos.access` + `orders.view` for **every** outlet in the order | The whole transaction |
| The staff member who took the order | The whole transaction |
| `orders.view.all` for the order's location (`pos_supervisor`, `location_manager`, `platform_admin`) | Every order at the location, whole |
| Local Bridge | Only the print documents of jobs it has claimed for its own printers |

## 6. Sensitive operations

| Operation | Controls |
|---|---|
| Order creation | `api.place_order` only, for signed-in customers and staff; guests through `api.place_guest_order`, which only the server may call (`service_role`), after Turnstile (ADR-130, 0137): the publishable key cannot place orders. The server reprices; idempotency key. Rate limits, enforced on the table for every caller (0051, ADR-077): 8 online orders an hour per customer, email or phone; 60 till orders per 10 minutes per cashier. Guests also: 10 an hour per network address (the hash the server passes) and 40 in 10 minutes per location (0137). Turnstile on guest checkout is on for launch (ADR-081). POS orders come from a registered terminal (ADR-031, proposed). |
| Price changes | `catalogue.price` + MFA. Effective-dated rows (history kept). Audit log entry. |
| Product import (ADR-098) | Store only. `catalogue.edit`; its prices `catalogue.price` + MFA and its stock `inventory.adjust`, each checked by the same functions as the product form. The file is read on the server; the database checks every row again. A missing permission stops the whole import. Audited (`catalogue.imported` and each product). |
| Tax categories and rates | `platform.manage` (the admin) + MFA. A deleted category is archived; its products move to a category with a rate in the same transaction. Audited. |
| Availability toggles | `catalogue.availability`. Audited (lightweight). |
| Cancellation after acceptance | `orders.cancel.after_accept` + MFA + reason. Audited. Inventory compensation movements. |
| Orders nobody marked collected (ADR-103) | `orders.cancel.after_accept` at the outlet, through `api.resolve_unknown_order` (Collected or Did not come; audited). While a part is Unknown, the database refuses any other change of its status to staff without that permission, to displays and to customers (0095); only the system's jobs may change it. The switch itself needs `settings.edit` and is audited. |
| Voiding unpaid POS orders | `pos.order.void_unpaid` + reason. Audited. |
| Refunds | `payments.refund` + MFA + step-up re-authentication (`amr` TOTP within the last 5 minutes). Total refunded ≤ paid (row lock). Item quantities ≤ sold. Audited. **Built for online card payments (2026-12-21, ADR-074):** Kitchen managers and the admin refund what remains of a card payment from the order page with a reason and an authenticator code; the server verifies the code first, then `api.request_refund` checks the permission at every outlet of the order and the fresh `amr` entry (`private.recent_totp`), and refuses with `STEP_UP_REQUIRED` otherwise. Item refunds come after the launch. |
| Finance pages (ADR-121) | `finance.manage` + MFA (the admin), checked by the database for every row. When `MAKOLA_FINANCE_CODE_MINUTES` is set, the app also asks for an authenticator code entered within that many minutes (`amr` TOTP) before any Finance page or action; unset, no lock. Reports (`reports.view`) locks with it (2026-12-26): its managers enter their own code through `unlockReports`, which opens nothing their session could not already open. |
| Staff and role changes | `staff.manage` + MFA. Guard rules in §4. Audited. An admin can reset another employee's two-step sign-in (`api.begin_staff_mfa_reset`, 0061; §8). The first admin of a new project is made with the secret key, once (0057; §8). |
| Settings and fees | `settings.edit` + MFA. Audited. Opening hours, special days, ordering settings and pausing online orders (ADR-066) are read with `settings.view` or `orders.view` at the outlet (Kitchen staff see them read-only) and changed with `settings.edit`; pausing and reopening online orders also with `orders.pause_online` (Kitchen staff, ADR-069). Delivery fees by distance (ADR-070) use a map point on the address that only the server sets: customers have no column grant on it, and editing the address clears it. **Sales tax (0060, ADR-081):** `platform.manage` + MFA, so the admin only, in Admin → Administration → Settings → Sales tax. A new rate starts from now and the old row is closed, so history is kept and past orders keep the rate they were charged; confirming a rate or changing its note updates the row in place. Audited (`tax.rate_changed`, `tax.rate_confirmed`). |
| Device pairing and revocation | `devices.manage` (or `displays.manage` at the outlet, for a Kitchen or Store display) + MFA. A display ticks lines (`api.kds_pick`) and starts parts (`api.kds_start`) only at its own outlet, with its device token (ADR-095). One-time codes, valid 10 minutes, 5 attempts. Audited. Immediate revocation. |
| Printer and route configuration | `print.configure` + MFA. Server-side validation (private network addresses only). Audited. |
| Reprints | `print.reprint` (staff) or `kds.reprint` (KDS, kitchen tickets of its outlet). A reason is required. "REPRINT" banner. Audited; receipt reprints visible in reports. |
| File uploads | The Server Action checks permission. Max 4 MB (Vercel body limit 4.5 MB); Admin makes larger pictures smaller in the browser first (`lib/admin/shrink-photo.ts`), and the server still checks each. MIME sniffed from magic bytes (JPEG/PNG/WebP only). Dimensions read and bounded. Re-encoded to WebP with metadata stripped (`sharp`). Stored at a generated path (`products/{product_id}/{uuid}.webp`), never a user-supplied filename. Storage policies allow writes only by staff with `catalogue.edit` for a division that offers the product. The decoded format, not the browser's claim, decides; Server Actions accept bodies up to 4.5 MB (`experimental.serverActions.bodySizeLimit`). As built: `apps/web/src/lib/admin/image.ts` (max edge 1200px, WebP quality 82) and `api.add_product_image`. Category photos (ADR-101) go the same way to `categories/{division_id}/{uuid}.webp`; the storage policies there allow only staff with `catalogue.edit` on that division (`private.can_write_category_image`), and `api.set_category_image` accepts only a stored file in that folder. Landing page photos (ADR-149) go to `landing/{uuid}.webp`, for the admin only (`private.can_write_landing_image`); links set there open only known pages, categories or `https://` addresses. Brand logos (ADR-150) go to `brands/{division_id}/{uuid}.webp`, for staff with `catalogue.edit` on that division (`private.can_write_brand_image`). Extra product photos use the product's folder and `api.add_product_photo`. A file is removed only by staff who may change that picture, and only when nothing uses it (`private.can_remove_picture`, ADR-148). |
| Purchase orders (ADR-115) | No order table is granted to any role. Costs are returned only with `inventory.order` or `inventory.pay` at the outlet, drafts only with `inventory.order`; Receive items is given what is still to come, never a cost. Nothing is sent to a supplier by the app |
| Transfers (ADR-119) | No transfer table is granted to any role. Writing and undoing need `inventory.adjust` at the outlet the stock leaves; seeing one needs `inventory.view` at either. Costs are returned only with `inventory.order` or `inventory.pay` at the outlet it left |
| Deliveries (ADR-112) | No delivery table is granted to any role. Without `inventory.pay` the reads leave out totals and payments. Invoices are in the private bucket `stock-invoices`: `inventory.receive` or `inventory.pay` at the outlet in the path may add one (also after the delivery, ADR-134), `inventory.view` there may read it, through links of ten minutes. The Pay run (ADR-134) shows those who receive the deliveries with no invoice and the checks waiting, never an amount; who hands a check over and who took it are recorded. Every photo is decoded and re-encoded on the server, up to 4 MB |
| Stock tablet (ADR-156) | `api.tablet_state`, `tablet_unlock`, `tablet_lock` and `tablet_call` are the only functions a tablet may call: they need its device token, and `tablet_call` also the person's session, each in its own cookie. The person's rights are read afresh on every call and count only inside it, so revoking a role, a person or the tablet works at once. A tablet is never told the expected stock, a cost or a username. `api.set_tablet_pin` is for the server only, after it checked the person's password. Counts: no role is granted the tables; reading needs `inventory.view`, approving `inventory.adjust` + MFA |
| Assets (ADR-108) | No asset table is granted to any role: reads and writes go only through `api.*` functions that check `assets.*` at the asset's location. Without `assets.costs`, every read, the history and the CSV export leave money out, and receipts and invoices cannot be added or opened (in the function and in the storage policy). An editor without costs never overwrites a stored price. Retiring needs `assets.retire` + MFA and a reason; nothing is deleted. Plans, logging, correcting and taking back repairs and services need `assets.edit`; a cost is entered only with `assets.costs`, and a cost the person cannot see is never overwritten. The Maintenance page reads with `assets.view`, its total cost only with `assets.costs`. Photos and papers: private bucket `asset-files`, 4 MB, a photo through the product photo intake, a paper kept only when its first bytes are `%PDF-` and otherwise re-encoded to WebP, at a generated path (`assets/{asset}/…`). They are read through 10-minute signed links. Every change is audited. CSV cells that a spreadsheet would run as a formula are prefixed with `'`. |
| Webhooks | Raw body ≤ 256 KB. Stripe signature verified. Event id dedupe (`payment_events` unique). Amount, currency and order cross-checked before applying. |

## 7. Sessions, cookies and cross-subdomain security

### 7.1 Decision (ADR-040, owner decision 2026-12-19)
One Supabase Auth project with **two kinds of session**: one shared **customer** session for the customer sites, and separate **staff** sessions per staff host. Customer sites and staff surfaces never share a host (ADR-042). Since ADR-047, one staff sign-in starts a **session family**. Moving to another staff host adds a session to that family through a secure handoff, so staff sign in once for every authorized application (§12.4).

### 7.2 Cookie settings

| Cookie | Set on | `Domain` | `Path` | `HttpOnly` | `Secure` | `SameSite` | Purpose |
|---|---|---|---|---|---|---|---|
| `mk-cust` (Supabase session, custom name) | the main site, `kitchen.`, `store.` (ADR-051) | **Parent**: `.makolamarketplace.com` (the configured root without its port) | `/` | **Yes** | Yes outside development | Lax | One customer sign-in for every customer site |
| `mk-staff` (Supabase session, custom name) | each staff host (`admin.`, `pos.`) | **None** (host-only) | `/` | **Yes** | Yes outside development | Lax | Staff session per host; all of one sign-in's sessions form a **session family** joined by handoff (§12.4, ADR-047) |
| `mk-device` (device token) | `admin.` (KDS) and `pos.` (terminal, ADR-031) | None | `/kds` on admin; `/` on pos | Yes | Yes outside development | Strict | Device identity, read only by server code, sent to the database as the `x-makola-device-token` header with the publishable key (ADR-056) |
| `mk-tablet`, `mk-tablet-in` (the tablet's token; the person's session) | `admin.` | None | `/tablet` | Yes | Yes outside development | Strict | The stock tablet (ADR-156). The second ends with the lock: 5 quiet minutes, 12 hours at most. Only its hash is stored |
| `mk_preview_app` | preview deployments only | None | `/` | Yes | Yes | Lax | Preview app selector (DOMAIN §2) |

Why every session cookie is HttpOnly:
- **Customer sites** use Supabase **only from the server**: Server Components, Server Actions and route handlers. No browser Supabase client holds a customer session. Tracking and order pages poll through the server.
- **Staff pages that need Realtime** fetch a short-lived access token from `GET /api/session/realtime-token`. That route accepts only same-origin fetches (it requires the `x-makola-client: web` header, which a cross-origin page cannot send without a CORS preflight that is never approved, and refuses any `Sec-Fetch-Site` other than `same-origin` when the browser sends one), requires a staff session and returns only the current access token. The **refresh token is never readable by JavaScript**, so an XSS bug cannot take over an account persistently.
- `@supabase/ssr` 0.12 writes non-HttpOnly cookies by default, so `createCookieClient` in `@makola/auth` overrides the name, `HttpOnly`, `Secure`, `SameSite`, `Path` and `Domain` of every cookie it writes, and ignores cookies of the other audience. Verified in M1.8: the e2e tests read `document.cookie` on every host and find no session cookie.

Sessions are refreshed in `proxy.ts` on authenticated route trees only, and only when the request carries a session cookie:
- customer: `/account`, `/checkout`, `/orders`, `/auth`;
- every route on `admin.` and `pos.`.

Public menu pages and the landing page do not touch auth cookies, so they stay cacheable. Their account panel or header loads the signed-in state from a small same-origin endpoint (`/api/me`, no-store), which answers on every customer host, the main site included (ADR-051).

### 7.3 Why the parent-domain customer cookie is acceptable now
ADR-004 rejected parent-domain cookies because the session would be readable by JavaScript on every subdomain. Under ADR-040:
- the customer cookie is **HttpOnly** and is read only by our servers;
- **staff sessions use a different cookie, never shared across hosts**, so a customer-site bug cannot reach a staff session;
- the domain is first-party only.

The hardening rules:
- every `*.makolamarketplace.com` DNS name is ours;
- marketing or third-party tools use a different domain;
- no wildcard DNS;
- a quarterly check for dangling CNAMEs (subdomain takeover would expose the customer cookie, R-12);
- strict CSP on all hosts.

### 7.4 Redirect and callback safety
- `redirectTo` for auth emails is always `getAppUrl(currentApp, "/auth/confirm")`, where `currentApp` comes from the resolved host. Customer emails return to the customer site that sent them (the main site, `kitchen.` or `store.`); staff accounts receive no auth emails.
- The `next` parameter after sign-in must be a relative path that starts with `/` and not `//`, with no backslashes and no scheme. A path whose dot segments resolve to `//host` (such as `/.//evil.example`) is refused too (fixed 2026-12-22). Anything else becomes `/`.
- **Continue with Google (ADR-055):** server-side PKCE only. The code verifier and the return path sit in HttpOnly cookies, and the callback (`/auth/callback` on customer hosts) puts the session in `mk-cust`; no token is ever in a URL or browser storage. Staff accounts are signed out and refused. A callback without the verifier cookie fails (e2e).
- Clearing session cookies never passes the `name` option to `cookies().set`: it renamed every chunk (`mk-cust.0`, `mk-cust.1`) to the base name, and a large session survived sign-out (fixed 2026-12-20; e2e).
- Supabase redirect allowlists list exact URLs per environment ([DOMAIN_AND_ENVIRONMENT_SETUP.md §5](DOMAIN_AND_ENVIRONMENT_SETUP.md#5-supabase-and-email)).

### 7.5 CSRF and CORS
- **Server Actions:** Next.js compares the `Origin` host with the request host and rejects mismatches. `serverActions.allowedOrigins` is empty.
- **Mutating route handlers** (POST/PUT/DELETE) call `assertSameOrigin(request)` from `@makola/auth`. It compares `Origin` (or `Referer`) with the resolved host. Webhooks are exempt and use signature authentication; bridge calls go to Supabase, not to the web app.
- **No wildcard CORS.** Cross-app calls are not part of the architecture. Any future exception uses `trustedOrigins()` from `@makola/config`.
- **Request size:** Server Actions are capped at 4.5 MB by Next (`serverActions.bodySizeLimit`; product photos are uploaded through them). Route handlers cap their own bodies (the CSP report endpoint at 16 KB). A tighter cap outside uploads was planned but is not built (R-64).

### 7.6 Security headers (all hosts)
Built in M3.8 (ADR-077). Headers on every host:
- **`Content-Security-Policy`, enforced**, built per request in `proxy.ts` (`apps/web/src/lib/security/csp.ts`) with a fresh nonce:
  - `script-src 'self' 'nonce-…' 'strict-dynamic'` (`'unsafe-eval'` only under `next dev`); Next puts the nonce on its own scripts;
  - `'wasm-unsafe-eval'` only on a staff host's room-check page `/assets/checks/<id>` (ADR-128), for the WebAssembly label reader. It lets the page compile WebAssembly, not run JavaScript `eval`. The reader's file is self-hosted under `/media/vendor/`, and links into the page load it in full, because a policy stays with the page first loaded;
  - `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:` and the Supabase origin; `connect-src 'self'`, the Supabase origin (https and wss) and Sentry's ingest origin when a DSN is set; `font-src`, `media-src`, `manifest-src 'self'`; `worker-src 'self' blob:`;
  - Stripe only on the Pay page `/orders/<ref>/pay` of a customer host: `js.stripe.com` (script and frame), `hooks.stripe.com` (frame), `api.stripe.com` (connect), `*.stripe.com` (images);
  - Turnstile (`challenges.cloudflare.com`) only on customer hosts, and only when both Turnstile keys are set;
  - `form-action 'self'`, plus the admin and POS origins on staff hosts (the handoff, §12.4), plus the Supabase origin and `accounts.google.com` on customer hosts when Google sign-in is on;
  - `frame-src 'none'` except Stripe's frames on the Pay page, Turnstile's when on, and `www.google.com` on the customer sites only (ADR-106), for the map window (no key, sandboxed, no referrer; loaded only when a visitor opens it); `frame-ancestors 'none'`, `base-uri 'none'`, `object-src 'none'`, `upgrade-insecure-requests` over HTTPS;
  - `report-uri /api/csp-report`: the endpoint logs `csp-violation` with the directive, the blocked origin and the path (tokens scrubbed), stores nothing, and refuses bodies over 16 KB.
- **`Strict-Transport-Security: max-age=63072000`** (production).
- **`X-Content-Type-Options: nosniff`**, **`Referrer-Policy: strict-origin-when-cross-origin`**, **`X-Frame-Options: DENY`**.
- **`Permissions-Policy`**: `camera=(), microphone=(), geolocation=(), payment=()`; on the Pay page `payment=(self "https://js.stripe.com")` (ADR-074); on `admin.` only, `camera=(self)` for the invoice scanner (ADR-112). The camera opens on `pos.` when barcode scanning arrives (Phase 6). Screen wake lock needs no entry (it is allowed for the page's own origin by default).
- **Staff hosts** (`admin.`, `pos.`) and holding pages also send `X-Robots-Tag: noindex`. `admin.` loads no third-party script.

Because of the nonce, **every page renders per request**: the root layouts call `connection()`, and no page is cached whole. Fonts are self-hosted through `next/font`, so no font origin is allowed. Zod runs with `jitless` (its eval probe would otherwise be reported on every page). The `security` e2e project loads the main customer and staff pages and fails on any violation, collected across every navigation; run it against a production build too, because `next dev` allows eval.

**Data API.** The hosted API exposes only the `public` and `api` schemas (`graphql_public` removed in `supabase/config.jsonc`). pgTAP `25_launch_readiness` fixes which tables and functions each API role can reach.

## 8. Staff and device authentication

| Actor | Method |
|---|---|
| Customer | Email + password on `kitchen.` / `store.` (shared session); Continue with Google when switched on (ADR-055). Sign-in throttled per email and per network address, sign-up and reset per email and address (ADR-077). Turnstile on sign-in, sign-up, password reset and guest checkout, on for launch (ADR-081; below). Magic links and phone OTP later. |
| Kitchen staff and managers | **Username + password** at `admin.makolamarketplace.com/sign-in`. Throttled (below). No Turnstile widget: a till must not depend on Cloudflare. |
| Managers, location managers, platform admins | Password + TOTP MFA (`aal2`) required before any MFA-marked permission counts. Enrolment is forced at first sign-in for those roles. |
| Cashiers (POS v1, ADR-013 accepted) | **Username + password** on `pos.`. Session capped at 12 h. A 10-minute idle lock requires the password again. Phase 6 adds PIN unlock and cashier switching. |
| POS terminal (ADR-031, proposed) | Paired once as a `pos_terminal` device; the httpOnly cookie identifies the station. It does not replace staff sign-in. |
| KDS display | Paired `kds_display` device (§3.1 capabilities); no staff session needed |
| Stock tablet (ADR-156) | Paired `stock_tablet` device, then a name and a 4-digit PIN (bcrypt). Set with the person's password, through the same limits as staff sign-in. 5 wrong tries wait 15 minutes, 10 need a new PIN; both are audited. Separate from the till PIN of §12.7 |
| Local Bridge | Paired `local_bridge` device; token stored with DPAPI ([hardware doc §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-devices-adr-027-adr-056)) |

**Username sign-in** does not reveal whether a username exists: the response is uniform and padded to at least 900 ms, the same pattern as the reference app. Throttling is per username and per IP hash, stored in `private.login_attempts`.

**Staff throttle (`private.login_throttled`, 0059, ADR-081).** Sign-in, the till unlock and manager approval share it:
- An address the person has signed in from in the last 30 days is **known**. It gets its own five wrong tries in 15 minutes, counted since its own last success, and its tries count against nobody else.
- Every other address shares one limit: five wrong tries for that username in 15 minutes. A success elsewhere does not reset it, so a busy till gives a guesser no extra tries.
- One address, any username: 20 wrong tries in 15 minutes.
- So an outsider who knows a username can no longer lock that person out or keep their till locked (the rule before 0059). Limits of the rule: R-76.

**Password calls reach Supabase Auth only from the server (ADR-081).**
- Supabase Auth has **CAPTCHA protection** on (Turnstile), locally and hosted. It refuses a password sign-in, a sign-up or a password reset that carries only the publishable key and no valid Turnstile token (`captcha_failed`). Session refresh and email-link verification are not affected.
- The app makes those calls with the server key, through `passwordSignIn`, `signUpWithPassword` and `sendPasswordResetEmail` in `packages/database/src/admin.ts`. A request with the server key passes without a token. Each call uses its own client, dropped afterwards, so a session never stays on a client that holds the server key. The caller applies its throttle first and still checks the account type before any cookie is set.
- So the app's throttles, and its Turnstile check, cannot be skipped by calling Supabase Auth directly. Before this, R-38's app-side throttle could be.
- **Turnstile** runs on customer sign-in, sign-up, password reset and guest checkout; the server verifies the token before it tries a password, creates an account, sends an email or places a guest order. The widget asks for a new token after every server answer, because a token works once. Staff flows have no widget.
- Locally and in CI the secret is Cloudflare's test secret that refuses every token, so the sign-in tests prove no path depends on a token. **No test, script or helper may call `auth.signInWithPassword`, sign-up or reset with the publishable key.**
- A guest order is not a Supabase Auth call: `api.place_order` can still be called directly (R-66).

**Staff session cap.**
- Staff permissions count only while the JWT's session belongs to a live session family that started less than 12 hours ago (ADR-047, §12.4; before M1.8 the session's own `created_at`). `private.staff_session_is_fresh()` enforces this inside `my_grants()`, so direct API calls are covered.
- The app signs staff out at the cap and applies the POS idle lock.
- Customer sessions follow the project's normal refresh policy. The project-wide session time-box is **not** used, because it would also log customers out (review F-26).

**Staff invitations (built, ADR-073).** The admin's request does the following:
1. `api.check_new_staff` validates username, name, details and roles with the admin's session;
2. the server creates the auth user with the secret key (`createStaffAuthUser`): the synthetic login address, `app_metadata.account_type = 'staff'`, a generated temporary password;
3. `api.create_staff_member`, with the admin's session, verifies that account and creates the `staff_members` row (`invited`, `must_change_password`) and its roles; on failure the unused auth user is deleted;
4. the admin sees the temporary password once. It is never stored or emailed.

**Staff details (built, ADR-086).** Email, phone and work details are seen by the admin and by managers for their own staff. Emergency contact, date of birth, address and private notes are returned only to the admin with two-step sign-in. They are kept in `private.staff_details`, which no session can read; the audit log records which details changed, not their values. ID numbers and bank details are not collected.

The staff member changes the password at first sign-in (`must_change_password`): until then `my_grants()` is empty and every staff page redirects to the change. The change goes through the employee's own session, so it keeps that session; `api.staff_password_changed` (service role) clears the flag. The change action itself refuses a session whose flag is not set (MAK-028): it is a public endpoint, so the page's redirect alone is no defence, and staff have no other way to set a new password without the current one. MFA enrolment follows for privileged roles. Staff accounts receive no auth emails.

**The first admin of a new project (0057, ADR-081).** `scripts/create-first-admin.mjs`, run once from the owner's PC, asks for the project's secret key (typed hidden, never stored), creates the sign-in account through the Auth admin API and calls `api.create_first_admin`. That function runs only for the secret key and only while no staff member has signed in; it uses the same checks as an invitation and writes `staff.first_admin_created` to the audit log. It prints a temporary password once. From the first sign-in on, every account is made in Admin → Staff ([DEPLOY §4 and §5](DEPLOY.md#4-staging)).

**Reset two-step sign-in (0061, ADR-081).** For a lost or replaced phone. In Admin → Staff, on an employee who has an authenticator, an admin (`staff.manage` + MFA) chooses "Reset two-step sign-in". `api.begin_staff_mfa_reset` checks the admin's own session, refuses the admin's own account, ends all of the employee's sessions and writes `staff.mfa_reset`; the server then removes the authenticator through the Auth admin API (`removeStaffMfaFactors`). The employee sets one up again at the next sign-in when their permissions need it. The password is not changed: after a stolen phone the admin also resets the password. The only admin losing their phone is fixed in the Supabase dashboard (R-75).

**Device authentication.** Pairing codes, token hashing, rotation, revocation and capability checks: ADR-027 and [hardware doc §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-devices-adr-027-adr-056). Devices never receive a Supabase session, the secret key, or table access.

## 9. Secrets management

- Secrets live only in `.env.local` (development), Vercel encrypted environment variables (the app, staging and production) and GitHub repository secrets (the `Deploy` workflow: the Supabase access token, the Vercel token, the SMTP account, the Turnstile secret and the order-email secrets; [DOMAIN §4](DOMAIN_AND_ENVIRONMENT_SETUP.md#4-variables)). A non-development build fails without a valid Supabase URL, publishable key and secret key.
- `SUPABASE_SECRET_KEY` is imported only by `packages/database/src/admin.ts`. That file starts with `import "server-only"` and exports named functions (`createStaffAuthUser`, `setStaffPassword`, `recordStaffPasswordChanged`, `passwordSignIn`, `signUpWithPassword`, `sendPasswordResetEmail`, `removeStaffMfaFactors`, `deleteStorageObject`, `applyPaymentEvent`, …), not a client.
- **Order emails (ADR-053):** the `notify-outbox` Edge Function holds the SMTP credentials and its shared secret `NOTIFY_CRON_SECRET` as function secrets (`supabase/functions/.env` locally, gitignored). It answers only a POST carrying that secret (constant-time check, otherwise 404). pg_cron reads the URL and secret from Vault. `api.claim_notifications` and `api.complete_notification` are executable by `service_role` only (pgTAP). The outbox stores no guest token, only its hash.
- The **Local Bridge and KDS hold no Supabase secret**. They use the public publishable key plus their own device token.
- Device tokens and pairing codes are high-entropy and stored only as SHA-256 hashes, so no server-side signing secret is needed for them.
- CI runs `pnpm check:secrets` (variable naming, server-only import graph; `apps/bridge` must not import `@makola/database/admin`) and a secret scanner (gitleaks) on every push.
- Keys are rotated through the Supabase dashboard. The rotation runbook is part of M3.

## 10. Security verification (testing)

- **pgTAP:**
  - an RLS matrix per table and principal: anon, customer A, customer B, a staff account presented as a customer, Kitchen staff, Store staff, `cashier@kitchen`, unified cashier, `pos_supervisor`, platform admin at aal1 and aal2, and a staff session older than 12 h;
  - `place_order` rejects client prices, wrong division ↔ offering pairs, unavailable offerings, a cashier without outlet access, a missing or revoked POS terminal (when required), and duplicate keys with a different payload;
  - division staff cannot read another division's items or totals through any table or function;
  - device functions: a revoked device fails; a token at the wrong location fails; missing capabilities fail; KDS projections contain no phone, email, address or amounts; a bridge cannot claim or report another bridge's jobs;
  - immutability triggers reject updates to snapshots even as `service_role`.
- **Playwright:**
  - customer SSO works between `kitchen.` and `store.`;
  - a customer session does not open `admin.` or `pos.`;
  - a staff account cannot sign in on customer sites;
  - a cashier cannot reach `admin./kitchen`;
  - Kitchen staff cannot see Store groups;
  - a customer cannot open another customer's order URL;
  - session cookies are HttpOnly (`document.cookie` contains no `mk-` session).
- **Access matrix** (pgTAP `25_launch_readiness`, M3.8): the exact tables anon may read, those only signed-in users may read, those no API role reads; the `api` functions anon may call and those only the server may call; no grant on any `private`, `sync` or `api` table; every view runs with the caller's rights; a customer reads only their own orders, customer row and payments. A new table or function fails the test until it is added on purpose.
- **Rate limits under load** (`pnpm load:rate-limits`, CI): 40 parallel tries against each sign-in, sign-up, reset and pairing limit; none may let through more than its limit (ADR-077, 0050). Order limits: pgTAP `26`.
- **CSP and accessibility** (Playwright `security` and `a11y` projects): no CSP violation on the main pages; axe (WCAG 2.2 AA) on the main customer and staff screens.
- **Deploy checks (ADR-081):** `/api/health` reports `server` ("down" when the secret key is missing or refused, so nobody could sign in) and `turnstile` ("on" when both Turnstile keys are set). The `Deploy` smoke test fails unless every host answers with the deployed commit, `server: ok` and `turnstile: on`. `e2e/security.spec.ts` proves that Supabase Auth refuses a direct password sign-in, sign-up and reset; pgTAP `30` to `33` cover the first admin, the column grants, the lockout rule, the retention jobs, sales tax and the authenticator reset.
- **Pre-launch review (M3.8, 2026-12-21):** done for the web platform: RLS and grants (access matrix above), dependency audit (`pnpm audit`: no known vulnerabilities), CSP, rate limits (four found not to hold under parallel requests and fixed in 0050; order limits found missing and added in 0051), pairing (R-50 fixed: a code of the wrong kind is refused before it is used; the platform-wide pairing limit is R-65). Device pairing and the bridge are reviewed again before the bridge pilot.

## 11. Security of the Local Operations Server (ADR-044; approved, built after K1)

> **Approved 2026-12-20; software built 2026-12-25 (ADR-133), on trial until the pilot (L6).** Full threat table and rules: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §13.
>
> As built (ADR-133):
> - The server pairs as a `site_server` device. It calls the cloud with the publishable key and its own token (`x-makola-device-token`, kept in `/etc/makola/site.token`, mode 600). It can reach only `api.sync_*`, for its own location (`private.require_site`). There is no mTLS client certificate.
> - It never holds the cloud's secret key.
> - The accounts of the location's active staff, verified MFA secrets included, are copied to the server (Q-29). Platform admins (holders of `staff.manage`) are not, and every recovery, confirmation and change token is blanked (ADR-137). The server's disk is encrypted, and backups are encrypted to a key kept off the server.
> - On the server, a person's permissions narrow to its location (0146).
> - Requests between the sides are checked again by the side that carries them out; the shop acts on one for 10 minutes only (ADR-157).
> - The server's device token may add a file for its own location, never read or replace one. Port 443 is the only open door, and it does not pass the database's API (ADR-157).
> - Ingest checks every event: the payload must match its hash, the table must be a site table, and the row must belong to that site. Since ADR-137 the stored row must be the site's too, the location must be named and be the site's, append-only rows are never changed or removed, and emails go only to the site's own orders' contacts.

- **Site identity.** Each LOS is a `site_server` device (ADR-027), paired by a manager with MFA. Its token (plus a recommended mTLS client certificate) can call only `api.sync_*`, scoped to its own location. Revocation is immediate.
- **Secrets.**
  - The cloud `SUPABASE_SECRET_KEY` never leaves the cloud.
  - The **local** stack's secret key exists only on the LOS, used only by its server code, never sent to browsers or devices.
  - Devices at the location keep using a publishable key plus their device token.
- **Ownership guards.** `private.assert_owner()` prevents either side from changing rows it does not own. Ingest validates scope, schema, integrity and catalogue version, and flags rather than drops questionable facts.
- **Offline staff authentication.**
  - Staff accounts replicate to their sites (password hashes; MFA factors subject to Q-29).
  - Sessions, the 12-hour cap and the idle lock work unchanged.
  - Passwords and authenticator apps are set only in the cloud; the shop server's pages send people there. A tablet PIN set at the shop works at once and is passed on to the cloud (ADR-157).
  - A site manager can suspend staff locally, offline (not built).
  - After 72 hours without a successful sync, privileged permissions are disabled at the site until it reconnects; no extension (built 2026-12-27, ADR-157).
  - Actions by staff whose permissions were revoked in the cloud during an outage are accepted, flagged and alerted.
- **Data at rest.** Full-disk encryption bound to TPM 2.0 with Secure Boot; encrypted off-site backups; a minimal cached customer subset; no card data; logs scrubbed.
- **Network.** Outbound-only connections; the LOS listens only on 443 to the staff VLAN; database ports never exposed; public certificates on the LAN.
- **Incident.** Revoke the site and its devices, reset the site's staff passwords and MFA, rotate the backup key, issue new certificates, provision a replacement.

## 12. Unified staff identity and workspaces (ADR-047)

The owner's brief of 2026-12-20 requires:
- one staff account and one sign-in for every authorized application;
- automatic redirection to a default workspace, or a Staff Workspace Selector (since ADR-050: to the first authorized application, with an app switcher instead of a selector);
- switching applications without re-entering credentials;
- independent server-side authorization everywhere;
- an offline path through the Local Operations Server.

This section is the specification. M1.8 builds the cloud part and Phase L the local part.

**Amended by ADR-050 (owner brief of 2026-12-20, "four applications").** Staff see **applications**, not workspaces: Makola Admin (every management module, in one sidebar) and Makola POS. Makola Kitchen and Makola Store are the customer sites (Q-34); staff take orders on the POS. Workspaces remain the registry and database rows that authorize each module and the handoff; the selector became a rarely needed "Choose an app" page and the switcher a compact app switcher (§12.3, §12.4).

**Built in M1.8 (2026-12-20):** migration `0010_staff_identity`, `@makola/auth`, the sign-in, MFA, selector and handoff routes on both staff hosts, and customer sign-in on `kitchen.` and `store.`. Where the build differs from the first draft of this section, the text below describes the build. Not built yet, with the milestone that brings it:
- the first-sign-in password change, staff invitations, the individual-grant API and the default-workspace screen: built in M3.3 (ADR-073);
- custom roles and the Roles and permissions page: built on 2026-12-22 (FR-A-03, ADR-082);
- manager approval with TOTP: when the first MFA-approvable action reaches the till (R-54); the password approval UI is built (M2.8, ADR-062);
- the POS idle lock: built in M2.7 (ADR-058, enforced by the database);
- `app_unavailable` and `offline_unavailable` workspace states: Phase L (the health check built in M3.8 reports the database and jobs, not per-app availability);
- the CSP `form-action` restriction on the handoff page: built in M3.8 (§7.6);
- Turnstile on customer sign-in, sign-up, password reset and guest checkout: on for launch, with CAPTCHA protection at Supabase Auth (ADR-081, §8). Customer magic-link sign-in: when demand appears.

### 12.1 Applications and entry points

| Application | Audience | Staff entry point |
|---|---|---|
| `admin.makolamarketplace.com` | Staff | `/sign-in`. Every management module is a path: `/kitchen`, `/store`, `/platform`, `/location`, later `/procurement`, `/receiving`, `/assets`, `/maintenance` |
| `pos.makolamarketplace.com` | Staff | `/sign-in` |
| `kitchen.makolamarketplace.com`, `store.makolamarketplace.com` | **Customers only** (ADR-040, ADR-042) | None: customer sites do not link to staff sign-in (owner request, 2026-12-22); staff open `admin.` or `pos.` directly. No staff page, staff cookie or staff API is ever served on these hosts (Q-34) |
| Location hosts (Phase L) | Staff | `/sign-in` on `pos.<site>.<ops-domain>` and `admin.<site>.<ops-domain>` |

Both staff sign-in pages use the same component and server code (`@makola/auth`). Signing in on either one signs the employee in to every staff application they are authorized for (§12.4).

### 12.2 Workspaces

A **workspace** is a destination defined in the registry (`@makola/config/workspaces.ts`, mirrored in the seeded table `public.workspaces`; a Vitest check keeps the two identical).

| Workspace key | Application and path | Authorized when the caller holds | Instances per |
|---|---|---|---|
| `pos.register` | `pos.` `/?division=<code>` | `pos.access` + `pos.order.create` at an outlet | outlet (division at a location) |
| `admin.dashboard` | `admin.` `/` (cross-division dashboard) | `admin.access` + `orders.view.all` | location |
| `admin.kitchen` | `admin.` `/kitchen` | `admin.access` + any of `catalogue.view`, `orders.view`, `reports.view`, `settings.view`, `staff.view` at a Kitchen outlet | outlet |
| ~~`admin.kitchen.kds`~~ | ~~`admin.` `/kitchen/kds`~~ (live in M2.6, **removed** by migration 0024, ADR-059: the board runs only on paired screens; Kitchen displays are set up with `admin.location`) | — | — |
| `admin.store` | `admin.` `/store/…` (M5.1) | as `admin.kitchen`, for a Store outlet | outlet |
| `admin.location` | `admin.` `/location`, which opens `/devices` (ADR-091; the page itself needs `devices.manage`, or `displays.manage` at a Kitchen or Store outlet, ADR-095) | `admin.access` + `devices.view` or `print.view` | location |
| `admin.assets` | `admin.` `/assets` (sort 65; Assets and maintenance, ADR-108) | `admin.access` + `assets.view` | location |
| `admin.platform` | `admin.` `/platform` | `admin.access` + `platform.manage` | — |
| `admin.procurement`, `admin.receiving` | `admin.` paths | `admin.access` + the module's permissions (defined with the module, Q-33; not in the registry yet) | location |

The registry order (`sort_order`) decides which workspace opens an application (§12.3) and is the order of the examples below. Every module page calls `requireWorkspace(key)`, which answers 403 (`forbidden()`) when the caller has no available instance of that workspace on this host.

**The Dashboard page** (`/`, ADR-125) is open to every Admin user, whatever their workspaces. It reads each figure through the database function of the page it links to, with the person's own session, so the database decides what appears and a refused part is left out. It shows Finance's refunds only when Finance would open without a new code (ADR-121).

Examples from the brief:

| Employee | Holds | Lands on |
|---|---|---|
| Kitchen cashier | `cashier@kitchen` | `pos.register` (Kitchen) directly: their only workspace |
| Kitchen manager | `division_manager@kitchen` | `admin.kitchen` (Admin opens on its first module they may use); on a paired till, `pos.register` (ADR-087) |
| Store cashier | `cashier@store` | `pos.register` (Store); `admin.store` too if also given Store staff duties |
| Procurement officer, receiving clerk | The module roles (when specified) | `admin.procurement`, `admin.receiving` |
| General manager | `location_manager` + `division_manager` in both divisions | `admin.dashboard` (their default) |

- `api.my_workspaces()` returns `{key, app, path, label, description, division_id, division_code, division_name, location_id, location_name, status, is_default}` for every authorized instance, in registry order. `status` is `available` or `planned` (module not built yet). `app_unavailable` (health check failing) and `offline_unavailable` (on a location server, for cloud-only workspaces) are added with M3.8 and Phase L.
- **Default workspace:** `staff_members.default_workspace` (key + division + location). It is set only by the admin (`api.set_default_workspace`, Q-36; admin only since ADR-073), and must be one of the employee's authorized instances. Employees cannot change it; they open their other applications from the app switcher and Admin modules from the sidebar. A default that is no longer authorized is ignored.

### 12.3 Redirect after sign-in

1. If `next` is a safe relative path on **this** host (§7.4) and the caller may open it, go there. Then, on a **paired till** (`pos.` with a device cookie), the register opens for anyone who may use it, a manager included, before any default (ADR-087).
2. Otherwise go to the **default** workspace if it is still authorized and available.
3. Otherwise open the first **application the caller's roles open**, **Makola Admin before Makola POS** (ADR-050, ADR-059). Access that comes only from an individual grant (`staff_permission_grants`) never decides the landing: a cashier given a receiving grant lands on the POS and finds Admin in the app switcher (`via_role` in `api.my_workspaces()`, migration 0027). With nothing from roles, the first application they may open at all. Each opens on its entry workspace: the default if it belongs to that application, else its first available workspace in registry order (Admin: the dashboard, then the modules). Administrators therefore land on the Admin dashboard, never on a selection screen.
   "Continue" on the sign-in page (already signed in) and on the two-step page (already verified) runs this same landing (ADR-060); only the 403 page links to Choose an app.
4. If the caller has workspaces but none is available yet (only planned modules), show **Choose an app** (`/workspaces` on both staff hosts), which explains that nothing is open yet.
5. With no workspace at all: a "No app has been assigned to you. Ask your manager." screen, plus sign-out.

When the destination is on another staff host, the redirect uses the handoff (§12.4). **A redirect is never an authorization.** The destination checks the session, the application entry permission, the module permission and, in the database, every row and function.

### 12.4 Session family and handoff between staff hosts

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as admin. server
  participant DB as Postgres
  participant P as pos. server
  participant SA as Supabase Auth
  B->>A: POST /sign-in (username, password)
  A->>SA: signInWithPassword
  A->>DB: api.staff_session_start(session_id, admin) [service role] → family F (started_at, mfa_verified_at)
  A-->>B: Set-Cookie mk-staff (host-only, admin.) → landing per §12.3
  B->>A: Server Action openWorkspace(pos.register | kitchen | location)
  A->>DB: api.create_workspace_handoff → checks my_workspaces; stores sha256(secret), F, workspace instance, target pos, expires +60 s
  A-->>B: auto-submitting form POST to pos./auth/handoff (secret in body)
  B->>P: POST /auth/handoff (Origin: admin.)
  P->>P: Origin ∈ staff hosts
  P->>DB: api.redeem_workspace_handoff(secret, pos) [service role] (single use, unexpired, target = pos, family live, staff active, workspace still authorized)
  P->>SA: mint session for the staff user (admin API magic-link token, verified server-side)
  P->>DB: api.staff_session_join(new session_id, F, pos) [service role]
  P-->>B: Set-Cookie mk-staff (host-only, pos.) → 303 to the workspace path
```

- **Secret:** 256 bits, stored only as SHA-256, valid 60 seconds, single use (atomic `update … where used_at is null`). It is bound to the family, the target application and the workspace instance (key, division, location); the target redirects to that workspace's path, never to a path from the request. It is carried in a POST body. It is **never** put in a URL or in browser storage. Creating one is limited to 30 per family per 10 minutes. The `/auth/handoff` responses send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. A CSP `form-action` limited to the staff origins follows with the CSP rollout (M3.8).
- **Login CSRF:** the target accepts a handoff only from an `Origin` that is a staff host in the app registry (403 otherwise, before the secret is read). Customer hosts and foreign sites are refused. Any session already on the target host is signed out first, so a handoff never mixes two employees.
- **Minting the target session:** a server-only function in `@makola/database/admin` (`mintStaffSession`). It generates a magic-link token for the staff user's synthetic address with the admin API (no email is sent), refuses any account whose `app_metadata.account_type` is not `staff`, and verifies the token hash on a storage-less client; the target then stores the session in its own host-only cookie. **Spike result (2026-12-20, Supabase CLI 3.7.0, supabase-js 2.120.1): it works.** The session is `aal1` with the staff claims, takes about 70 ms, a replayed token is refused, and Mailpit receives no email. Supabase keeps one pending token per user, so two simultaneous handoffs of the same employee can invalidate each other's token; `mintStaffSession` retries up to three times.
- **Family rules** (`private.staff_session_families`, `private.staff_sessions`):
  - The 12-hour cap counts from the family's `started_at`. A handoff never extends it. `private.staff_session_is_fresh()` checks the family, not the individual session.
  - MFA: `private.staff_mfa_ok()` is true when the JWT is `aal2` **or** the family recorded a TOTP verification (`api.record_session_mfa`, called after a successful challenge). It replaces the raw `aal` check in `my_grants()`. An employee whose roles include an MFA permission must enrol (or answer a challenge) at `/mfa` before any workspace opens. Step-up for refunds (TOTP within 5 minutes, `amr`) remains per session.
  - **Sign-out** on any staff host ends the family (`api.end_my_session_family`): its sessions are deleted from `auth.sessions` (revoking their refresh tokens), and the family is marked ended. `my_grants()` returns nothing for a session whose family has ended, so access stops at the next request even though an access token may still be unexpired.
  - Suspending or deactivating an employee ends **all** of their families.
- **POS idle lock** (M2.7) stays per application: after 10 idle minutes the register asks for the password (or PIN, §12.7) again. It does not end the family. *As built (ADR-058): the database refuses every POS read and write of a session idle for 10 minutes (`MAKOLA_POS_LOCKED`); unlocking re-checks the cashier's own password with the sign-in throttle, then lifts the lock with the service role. Admin sessions never lock.*
- **App switcher** (ADR-050): a compact icon button labelled "Switch app" in the header of Admin and the POS, listing only the applications the employee may open (from `api.my_workspaces()`, through `appEntries`); the current one is ticked. It is **not shown** to staff with a single application. Inside Admin, modules are sidebar links, shown only when the employee's workspaces include them. Switching within the same host is a normal navigation; switching hosts uses the handoff. Both go through the `openWorkspace` Server Action, which re-checks the instance server-side.
- **Realtime token:** `GET /api/session/realtime-token` on staff hosts returns only the current access token and its expiry, to same-origin fetches carrying `x-makola-client: web` (§7.2).

### 12.5 Permission model summary

| Need (brief §2) | Mechanism |
|---|---|
| Multiple roles per employee | `staff_role_assignments`, any number, each scoped by division and location (existing) |
| Multiple application access permissions | `admin.access`, `pos.access` (and future application keys), granted through roles or individually |
| Division- and location-specific permissions | Assignment and grant scopes, evaluated per outlet (`my_outlets()`, existing) |
| Module-specific permissions | Permission keys per module (§3); routes and RPCs check them |
| Individual operational permissions | `staff_permission_grants (id, staff_member_id, permission_key, division_id null, location_id null, granted_by, reason, expires_at null, created_at, revoked_at, revoked_by)`, included by `my_grants()` (so by `my_outlets()` and every RLS check) while unrevoked and unexpired; the granting API, with guard rules as for roles and auditing, arrives with M3.3 |
| Manager approval permissions | `approvable` permissions plus single-use approvals (§12.6) |
| Cashier permissions | `cashier`, `pos_supervisor` roles (existing) |
| Activation and deactivation | `staff_members.status`: `invited` → `active` (first sign-in with password change) → `suspended` (reversible) or `deactivated` (permanent; username reserved). Suspension and deactivation end all session families at once |

**No single role field decides access.** Every check asks "does this caller hold permission P at outlet or location X now?", combining all active assignments and grants.

### 12.6 Manager approval

- An action whose permission the requester lacks, and which is `approvable`, shows "Manager approval needed".
- A manager present at the device verifies with their username and password (plus TOTP if the permission requires MFA), or with their PIN on a registered terminal if PINs are approved (§12.7).
- `api.create_approval(action_key, target_type, target_id, outlet_id, approver_username, approver_password, reason)`:
  1. verifies the credentials **without** creating a session for the manager (bcrypt check in SQL against `auth.users`; throttled like sign-in);
  2. checks that the approver holds the permission at the outlet, is not the requester, and is active;
  3. stores an approval valid for 2 minutes, bound to the action, the target and the requester's session.
- The action's RPC accepts `approval_id` and consumes it atomically (`private.consume_approval`, which raises `MAKOLA_APPROVAL_INVALID`).
- M1.8 builds the SQL with the password method only. When the approved permission requires MFA, `create_approval` returns `MAKOLA_MFA_REQUIRED` until TOTP approvals arrive (M2.8), together with the first approvable action and its dialog.
- **As built (M2.8, ADR-062):** the first approvable actions are on the till: voiding an unpaid order (`api.pos_void_unpaid(order, reason, approval)`, target `order`) and the cutoff override (`cutoff_approvals` in `quote_cart` / `place_order`, target `order_request` = the idempotency key; checked by the quote, used by the order). Neither permission requires MFA, so TOTP approvals are still not built (R-54).
- The audit log records the requester, the approver, the action and the reason.
- Failed approver verifications count towards the approver's sign-in throttling.

### 12.7 Staff PIN (Phase 6, Q-35)

- A 6-digit PIN per employee, stored as a slow hash (bcrypt), never in clear and never shown.
- It is accepted **only on registered POS terminals** (ADR-031), for: unlocking the idle lock, switching cashier on a terminal, and manager approvals. It is never accepted as a sign-in on an unregistered device, and never by `admin.`.
- Five failures lock PIN use for that employee until a password sign-in. Every PIN use is audited.
- Phase 6 (M6.1), as the owner confirmed (Q-35). Passwords until then.

### 12.8 Offline authentication on the Local Operations Server (Phase L)

See [OFFLINE_FIRST §13](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md#13-security-and-staff-sign-in) for the full rules. In summary:
- the same identity, roles, grants, workspaces and status are replicated to the location (cloud-owned, read-only there);
- staff sign in locally with the same credentials;
- families, handoff, the 12-hour cap, approvals and PINs work the same on the location hosts;
- cloud-only workspaces show as `offline_unavailable`;
- privileged permissions lapse after 72 hours without a sync (ADR-157);
- a site manager can suspend locally (not built);
- all authentication audit events sync up with priority.

### 12.9 Verification (M1.8 and later)

- **pgTAP:**
  - `my_workspaces()` returns exactly the authorized instances for every role in the access matrix;
  - a Kitchen-only employee gets no Store, POS or admin-only workspaces;
  - a cashier without `admin.access` cannot call admin RPCs;
  - an individual grant adds one permission in its scope only, and stops at `expires_at`;
  - an ended family yields an empty `my_outlets()`;
  - the 12-hour cap counts from the family start;
  - a handoff secret is single-use, expires, and is refused for another target or a suspended employee;
  - an approval is single-use, bound to its action and target, and refused for self-approval.
- **Playwright:**
  - sign in once on `admin.`, then switch to `pos.` with no credential prompt;
  - sign-out on `pos.` signs out `admin.` too;
  - a cashier lands directly on the register; an employee with Admin and the POS lands in Admin and sees the app switcher; an employee with one application sees no switcher, and the Admin sidebar shows only the modules they may open;
  - a Kitchen manager cannot open `/store`, `/platform` or the Store's register (403 page, not only a hidden link); Kitchen staff cannot open `pos.` at all;
  - a handoff POST from a customer host or a foreign origin is refused;
  - a replayed handoff secret is refused;
  - no `mk-staff` cookie is ever set on `kitchen.` or `store.`;
  - `document.cookie` holds no session on any host.
- **Result (M1.8, 2026-12-20):** every item above passes locally: `06_staff_identity.test.sql` (88 pgTAP tests; 351 in total), the Playwright projects `auth` (15 tests) and `auth-cookies-{chrome,edge,firefox}` (3 tests each), and the Vitest suites for `@makola/auth` (open-redirect, origin and cookie rules) and the workspace registry. CI has not run yet (no remote).

