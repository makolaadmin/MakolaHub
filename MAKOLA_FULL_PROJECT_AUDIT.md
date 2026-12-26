# Makola: full project audit and production readiness assessment

**Date:** 26 December 2026
**Code audited:** branch `predeploy-hardening` at `da6e050`, plus the uncommitted working tree on that day (migrations up to `0151`, adverts `0152` in progress)
**Method:** inspection only. No source, configuration or schema was changed. Database reproductions ran on the local stack (`supabase_db_makola-rev`) inside transactions that were rolled back. No real payment provider, email provider or hosted environment was contacted.

---

## 1. Executive summary

### Verdict: not ready for production

Makola is **not ready to launch in its current state**. The core of the system is well built. Prices, totals, permissions and divisions are decided by the database, never by the browser. Every table has row-level security. The card-payment path cannot charge a customer without an order, or mark an order paid without the payment provider. Stock cannot go below zero, even under parallel orders. The automated suites are large and mostly green.

Five things stop a launch today:

1. **Two critical security holes in code that is already committed.** The shop-server sync interface (Phase L, ADR-133, commit `da6e050`) ships to the cloud with the next deploy, whether or not a shop server is ever installed.
   - **Staff credentials ([MAK-001](#mak-001)).** Any location manager can register a "shop server" and download every staff account's password hash and two-step secret, the owner's included.
   - **Cloud data ([MAK-002](#mak-002)).** That shop server can then rewrite or delete cloud data: customer accounts, audit history, and emails sent in Makola's name.
2. **The release pipeline is red ([MAK-003](#mak-003)).** On the current branch, CI fails before it builds, and the Deploy workflow refuses any commit whose CI did not pass. It fails for two reasons: the secrets check fails on a Phase L script, and the parallel-order test no longer has permission to order.
3. **No hosted environment exists yet ([MAK-004](#mak-004)).** Restore drills, rollback rehearsal, scheduled jobs, email delivery, CAPTCHA and production builds have never run outside this computer. The Privacy and Terms pages are still drafts.
4. **Staff cannot reliably look up past orders ([MAK-005](#mak-005)).** In Admin → Orders, choosing an earlier day can show an empty list, and exports can be silently incomplete. Locally, 23 December shows 0 of its 316 order parts.
5. **Money and stock records drift in specific, reproducible cases:**
   - a refund that failed at the card provider can be paid out twice ([MAK-006](#mak-006));
   - a staff refund can swallow a later automatic refund ([MAK-018](#mak-018));
   - cancelling a part after taking a missing item out puts the missing units back into stock ([MAK-011](#mak-011)).

   Three related behaviours follow Makola's written rules, but the rules leave gaps. They are **flagged for your decision**, not reported as bugs:
   - voiding a till sale after the goods were handed over ([MAK-008](#mak-008));
   - uncollected Store goods not returning to stock ([MAK-012](#mak-012));
   - shelf counts during trading ([MAK-013](#mak-013)).

Once the P0 and P1 items in [section 14](#14-recommended-fixes) are fixed and the launch gates in [section 15](#15-production-readiness-checklist) are passed, the platform should be fit for a controlled launch. The P0 items are mostly small, well-located changes.

### Issue counts

| Severity | Count |
|---|---|
| Critical | 2 |
| High | 6 |
| Medium | 24 |
| Low | 37 |
| Informational | 13 |

### Issues by classification

| Classification | Count |
|---|---|
| Confirmed defects (against Makola's own requirements, ADRs or documented rules; documentation defects included) | 26 |
| Likely or potential defects (clear in the code, not fully reproduced) | 10 |
| Test defects / regressions | 1 |
| Environmental (local data, missing environments) | 3 |
| Requirements gaps or conflicting rules, flagged for the owner | 4 |
| Design decisions, accepted or known risks (listed for re-confirmation) | 8 |
| Improvement opportunities | 30 |

### Main risks, in plain terms

- **Account takeover of the whole business** through the shop-server interface (MAK-001, MAK-002).
- **Not being able to deploy at all** until CI is green and a hosted environment exists (MAK-003, MAK-004).
- **Wrong money records:**
  - double refunds (MAK-006, MAK-019);
  - a refund silently withheld (MAK-018);
  - sales and tax figures missing kept charges (MAK-020);
  - supplier payments recorded above the invoice (MAK-016, MAK-017).
- **Phantom or missing stock**, which leads to overselling online or showing items as sold out when they are on the shelf (MAK-011 to MAK-014).
- **Silent truncation**, where pages and exports look complete but are not:
  - orders (MAK-005);
  - products beyond 1,000 (MAK-021);
  - bulk actions and exports (MAK-055).
- **Blind spots in operations.** Unexpected server errors are not logged or alerted (MAK-024). The order-email function is outside every automated check (MAK-025).

---

## 2. Project architecture overview

### Technology stack

- **Monorepo:** pnpm 11.29.1 workspace, Node 24 or later.
- **`apps/web`:** one Next.js 16.5.3 application (React 19.3.1) that serves five hosts through `apps/web/src/proxy.ts`:
  - the main site (landing page, joint checkout and customer accounts);
  - `kitchen.` (Kitchen menu);
  - `store.` (Store groceries);
  - `admin.` (back office and kitchen displays);
  - `pos.` (the till).

  Customer and staff audiences never share a host (ADR-040, ADR-042).
- **`apps/sync`:** the shop-server sync agent (Phase L, on trial), with `infra/site` holding the Docker Compose stack, backups and systemd units.
- **Packages:**
  - `auth`: Supabase server-side sessions, cookies and realtime;
  - `config`: environment schema, app registry, routing and deployments;
  - `database`: clients; `admin.ts` is the only user of the secret key;
  - `domain`: money and errors;
  - `ui`: components and tokens.
- **Database:** Supabase, Postgres 17, us-east-1. 147 migrations and 72 pgTAP test files. All business writes go through `SECURITY DEFINER` functions in the `api` schema. Orders are created only by `api.place_order`. Products carry no price or stock (ADR-005): prices, availability and stock belong to a division's outlet.
- **Hosting:** Vercel, region iad1. The GitHub Actions Deploy workflow uploads a prebuilt app, applies migrations, deploys the email function and smoke-tests the result.

### Modules

- **Customer side:**
  - Kitchen menu and Store shelves with search, filters and paging;
  - cookie cart;
  - joint checkout (one order, one part per division);
  - guest and account orders;
  - order tracking and cancellation;
  - rewards.
- **Admin:**
  - Dashboard, Orders, Reports, Customers, Staff and Roles;
  - Products, Categories, Import and Export;
  - Promotions and Rewards, Adverts;
  - Settings (hours, cutoffs, location);
  - Finance (transactions, refunds, payouts, deposits);
  - Stock, Purchase orders, Suppliers and Deliveries, Pay run, Transfers;
  - Facilities (assets, maintenance, room checks and labels);
  - Devices; audit log; the notifications bell.
- **Till (POS):**
  - register, tenders (cash, card present, pay codes), phone orders, holds;
  - voids with supervisor approval;
  - a 10-minute idle lock;
  - a customer second screen.
- **Displays:** the kitchen display (KDS) and the Store packing display. They are views only: realtime signals carry no data, and screens refetch by device token.
- **Shop server (Phase L):**
  - sync engine: an outbox up, a change log down, one owner per row;
  - site registration;
  - staff credential copy for local sign-in.
- **Printing (M3b):** not built. `private.route_print_jobs` is a stub that returns 0.

### External integrations

- **Stripe:** Payment Element and webhooks. Built, but switched off for launch; live mode is gated by `MAKOLA_PAYMENTS_LIVE`.
- **Cloudflare:** DNS and Turnstile CAPTCHA.
- **Email:** Google Workspace SMTP, used by Supabase Auth and by the `notify-outbox` edge function.
- **Sentry:** optional, errors only, scrubbed.
- **Supabase:** Storage (product photos, invoices), Realtime, Vault, pg_cron and pg_net.

### Background work

All of it is defined in migrations; none depends on a script that runs only on a developer's machine.

| Job | Schedule |
|---|---|
| Release scheduled orders, expire uncollected parts, auto-progress, missed-order checks | every minute (pg_cron) |
| Order emails: `notify_outbox` → edge function | every minute |
| `payments_sweep` → `/api/payments/sweep` | every minute |
| Restore availability | every 5 minutes |
| Purges, reward expiry, cron-history purge | daily |

---

## 3. Audit coverage

### How findings are classified

Every issue carries a classification. A finding counts as a **confirmed defect** only when it breaks one of Makola's own sources, or produces plainly wrong results. The sources are:
- the functional requirements (`docs/FUNCTIONAL_REQUIREMENTS.md`);
- the decisions (`docs/DECISIONS.md`);
- the database design and the known-issues register;
- the database's own constraints and tests.

Behaviour that follows a written rule is a **design decision**, even when another design is common elsewhere. Where the rules are silent or contradict each other, the item is **flagged for the owner**, not guessed. Generic e-commerce expectations were not applied as requirements.

### Modules inspected

Eight focused reviews ran in parallel, each reading the live database function definitions (`pg_get_functiondef`), not only the migration files:

1. Ordering, cart, checkout and pricing.
2. Payments, refunds and finance.
3. Authentication, sessions, authorization, row-level security and the API surface: all 90 public tables, 280 `api`/`sync` functions and all 32 `"use server"` files.
4. Inventory, purchasing, suppliers, deliveries, pay run, transfers and facilities.
5. Admin operations and reporting.
6. Till, kitchen display, devices, realtime and the shop-server sync engine.
7. Architecture, build and deploy, configuration, background jobs, observability, performance and dependencies.
8. Customer frontend, UX and accessibility: a read-only browser at desktop 1280×800 and mobile 390×844, plus axe accessibility scans.

### Workflows traced end to end

- Product published → shown on the storefront → added to cart → priced by the server → checkout → `api.place_order` → stock deducted → order shown to the kitchen → status changes → customer notified.
- Card checkout → payment intent → webhook → payment status → order released to the kitchen. Also: late payment after cancellation → automatic refund.
- Cancellation by the customer, staff, the unpaid-card timeout and not-collected expiry → refund → stock restoration.
- Item removed from an order part → refund → stock.
- Price change and sold-out item between cart and checkout.
- Purchase order → delivery → invoice → supplier payment and pay run.
- Transfer between outlets; stock count; adjustment.
- Staff created → role assigned → permission enforced → suspended, with sessions ending.
- Device paired → token rotated → revoked.
- Shop server registered → staff credentials copied → uploads accepted by the cloud.
- Dashboard and report figures recomputed independently from raw rows.

### Tests and checks run

| Check | Result |
|---|---|
| `check:independence` | Pass |
| `check:secrets` | **Fail**: `scripts/site-dev.mjs:149` (MAK-003) |
| Prettier `format:check` | Pass |
| TypeScript `typecheck` (every package) | Pass |
| ESLint | Pass |
| Stylelint | Pass |
| Vitest | 70 files, **1,004 tests pass** |
| `db:lint` (fails on warnings) | Pass |
| `db:test` (pgTAP) | 71 files, 2,680 tests: **3 fail**, all caused by a custom role `kk` in the local data (MAK-082), not by code |
| `db:concurrency` | **Fail**: permission denied for `place_order` (MAK-003) |
| Production build (`next build`, into a git-ignored `dist` folder) | Pass, no warnings |
| `pnpm audit --prod` | No known vulnerabilities (Deno imports of the email function are not covered: MAK-025) |
| End-to-end tests | Not run during the audit, because they write data. Earlier the same day, 61 till, kitchen display, checkout, Store display and order-parts tests passed |
| Independent recount of report figures (20 to 26 December) | Matched exactly: 291 orders, $2,790.61 gross, $18.22 tax |
| Stock reconciliation (on hand compared with the movement ledger) | 144 stock rows, **0 mismatches**, 0 negative |

### Checks not performed

- Anything on a hosted environment: Vercel, hosted Supabase, Stripe, SMTP, DNS, point-in-time recovery. None exists yet.
- GitHub Actions run history (no access from this machine).
- Real payment-provider behaviour: idempotency-key expiry, refund state changes.
- Load and volume testing; query timings at production data sizes.
- Safari and real phones; Admin screens in a browser after sign-in. Admin was reviewed through code and database.
- Flows that need form submissions in a browser (adding to cart, placing or cancelling an order, signing in). They were checked through code and database reproductions instead.
- `load:rate-limits`: not run, because it would have rate-limited this machine for the other session working on it.
- Tax rules, such as whether a promo code reduces the taxable amount. These wait on the accountant (Q-04).

### Areas that need further investigation

- The Phase L sync engine as a whole. Two of its defects are critical, and it should get a dedicated security review before any shop server is used (MAK-001, MAK-002, MAK-026, MAK-027).
- Behaviour at volume: the Orders page, the bell, report queries and email throughput with months of data.
- Supabase Auth's handling of a password change at the first sign-in step when two-step sign-in is on (MAK-028).

### Work in progress at the time of the audit

Another working session was changing the code during the audit:

- rewards as one programme (`0151`), adverts (`0152`) and the supplier pay run (`0147`–`0150`);
- the Phase L sync engine. It is committed, but development continues.

Findings in that work are marked **[in progress]**. They still count: the pay run and rewards changes are what the next commit would ship.

The reproduction scripts referred to below sit in the audit's scratch folder on this computer. They may be cleared, but the steps are written out in each issue so the cases can be rebuilt.

---

## 4. Critical issues

<a id="mak-001"></a>
### MAK-001: A location manager can download every staff password hash and two-step secret, the owner's included

- **Severity:** Critical
- **Category:** Security
- **Status:** Confirmed. Reproduced twice, independently. Committed in `da6e050`.
- **Classification:** **Confirmed defect.** Violates ADR-133 §10 and OFFLINE_FIRST §13.3 ("its own location only", "staff assigned to it") and the ADR-073 rule that staff and authenticator management stays with admins.
- **Affected location:**
  - `api.create_site`, whose only check is `private.require_device_manager(location)`;
  - `api.device_pair`, which anonymous callers can use and which accepts `p_expected_kind = null`;
  - `api.sync_staff_auth`, `api.sync_hello` and `api.sync_pull` through `private.staff_auth_hash`;
  - `private.staff_auth_rows()`.
  These were added in migrations `0140`–`0146` (Phase L, ADR-133).

**Description.**
- Registering a shop server needs only `devices.manage` at one location, and the `location_manager` role has it.
- The site's device token then unlocks `api.sync_staff_auth`, which returns `private.staff_auth_rows()`.
- That function returns `to_jsonb()` of the full `auth.users`, `auth.identities` and `auth.mfa_factors` rows for **every** staff member in the business. It does not filter by location, role or status.
- The rows include:
  - `encrypted_password` (bcrypt);
  - `recovery_token`, `reauthentication_token` and the email-change tokens;
  - the TOTP `secret` of every authenticator.

**Evidence.** The live function definition:

```sql
with staff as (select distinct auth_user_id as id from public.staff_members where auth_user_id is not null)
select jsonb_build_object(
  'users', (select jsonb_agg(to_jsonb(u)) from auth.users u where u.id in (select id from staff)),
  'factors', (select jsonb_agg(to_jsonb(f)) from auth.mfa_factors f where f.user_id in (select id from staff)), ...
```

The reproduction ran in a rolled-back transaction, as a new staff member whose only role is `location_manager`, with two-step sign-in verified and no `staff.manage`. The chain `create_site` → `device_pair` (anonymous) → `sync_staff_auth` returned:
- 19 accounts, 18 with password hashes;
- **5 platform admins**;
- 8 authenticator secrets;
- 3 staff with no role at that location, and 3 inactive staff.

This contradicts OFFLINE_FIRST §13.3 ("the site receives the accounts of staff assigned to it") and ADR-133 §10 ("its own location only").

**Reproduction steps.**
1. Sign in as a location manager (two-step done).
2. Call `api.create_site({location_id, code})` and note the pairing code.
3. Call `api.device_pair(code, null)` with the publishable key.
4. Call `api.sync_staff_auth` with the returned device token.

**Expected behaviour.** Only a platform admin can register a site. The site receives only the sign-in data of active staff assigned to its location, and only the columns needed to check a password locally.

**Actual behaviour.** Any location manager, or anyone holding a site token, receives the complete staff credential store.

**Business impact.** Admin passwords can be cracked offline. Holding the TOTP secrets defeats two-step sign-in for every account, which means full control of the business: money, refunds, staff, customer data. A stolen shop computer or backup leaks the same data. Because the code is committed, this ships with the next cloud deploy even if no shop server is ever installed.

**Recommended fix.**
1. Require a platform permission for `create_site`, pairing-code re-issue and activation. For example `has_platform_permission('devices.manage')` with step-up.
2. Rewrite `staff_auth_rows(site)` to return only active staff with a live assignment at the site's location.
3. Project explicit columns: id, email, `encrypted_password`, and the factor secret only if offline two-step sign-in is truly required.
4. Leave out platform admins, so they always sign in through the cloud.
5. Build the 72-hour credential lifetime (Q-29) that ADR-133 lists as not built.
6. **Interim option:** until this is fixed, revoke `EXECUTE` on `api.create_site`, `api.sync_staff_auth` and `api.sync_ingest` from `authenticated` and `anon`, so the sync interface is closed in the cloud.
7. If any site has been registered anywhere beyond the local machine, reset all staff passwords and authenticators.

**Testing required.** pgTAP:
- `create_site` as a location manager raises `MAKOLA_FORBIDDEN`;
- `sync_staff_auth` returns no staff from other locations, no inactive staff, no platform admins and no `*_token` keys.

<a id="mak-002"></a>
### MAK-002: A shop server can overwrite or delete rows the cloud owns, take over customer accounts, erase audit history and send emails as Makola

- **Severity:** Critical
- **Category:** Security / Database integrity
- **Status:** Confirmed. Reproduced twice, independently. Committed.
- **Classification:** **Confirmed defect.** Violates single-writer ownership (ADR-045, ADR-076, ADR-133 §1: "the guard triggers refuse a write by anyone else") and the append-only audit rule.
- **Affected location:**
  - `api.sync_ingest`, then `sync.event_in_scope`, then `sync.apply_row`, then `sync.after_ingest`;
  - the `private.assert_owner` and append-only triggers, which are skipped while `makola.sync_apply` is on.

**Description.**
- `sync.event_in_scope` checks the owner and location in the **incoming** payload only. It never looks at the stored row's `owner_site_id`.
- The location check runs only when the payload includes a `location_id` key, so leaving the key out skips it.
- `sync.apply_row` then runs `insert … on conflict (pk) do update set <every column>`, or `delete` by key. While it does, every ownership and immutability trigger is off.
- `customers`, `reward_ledger` and `audit_logs` rows with no location are therefore writable across the whole business.
- `notification_outbox` events are accepted with no check at all.

**Evidence.** All in rolled-back transactions, with a site registered at location 1. Each event came back `applied`:
- **Customer takeover.** An update of a cloud customer linked to a sign-in set `email = attacker@…`, set `auth_user_id = null` and changed the name. The ingest then set `owner_site_id = null`, which hides the change.
- **Merge into another customer.** Setting `merged_into_id` to another customer means `private.my_customer_ids()` lets the second account read the first one's orders.
- **Audit and history deletion.** `delete` events removed a platform `audit_logs` row (`staff.signed_in`) and an `order_events` row of a cloud-owned order. Both tables are meant to be append-only.
- **Outbox abuse.** A `notification_outbox` row with an arbitrary recipient was inserted.

**Reproduction steps.**
1. Register and pair a site (see MAK-001).
2. Call `api.sync_ingest` with an event for an existing cloud row. Use `owner_site_id = <site>` in the payload and leave out `location_id`.

**Expected behaviour.** A site can insert new rows it owns, and update or delete only rows already owned by that site, at its location. Audit and history rows can never be deleted.

**Actual behaviour.** It can rewrite or delete cloud-owned rows business-wide, including customer identity, points, devices at its location (it can un-revoke a device or plant a token hash) and audit history.

**Business impact.**
- Customer accounts taken over and customer data exposed.
- Loyalty points created for anyone.
- Evidence of misuse erased.
- Makola's email used to send phishing.

Combined with MAK-001, any location manager can do all of this.

**Recommended fix.**
1. In `event_in_scope`, load the stored row. For update and delete, require `stored.owner_site_id = site`. Allow insert only when no row exists.
2. Require the location columns to be present and to match the site's location.
3. Refuse `delete` for `audit_logs`, `order_events`, payments and inventory movements. Refuse `audit_logs` rows with no location.
4. Accept `customers` only as inserts of new site-created rows, or as a short whitelist of fields on site-owned rows.
5. Validate `notification_outbox` against an order the site owns and that order's contact address, with known kinds only.
6. The interim option in MAK-001 (closing the sync functions in the cloud) also closes this.

**Testing required.** pgTAP: each of the following returns `rejected`:
- an update or delete of a cloud customer, cloud order, audit row, order event or device;
- a payload without `location_id`;
- a row owned by another site;
- an outbox row for an order the site does not own.

---

## 5. High-priority issues

<a id="mak-003"></a>
### MAK-003: CI fails on the current branch, so the Deploy workflow cannot run

- **Severity:** High (launch blocker)
- **Category:** Infrastructure
- **Status:** Confirmed by running the checks.
- **Classification:** **Test defect and regression.** `db-concurrency.mjs` no longer matches the intended design after ADR-130 / migration 0137, which deliberately moved guest orders behind the server. The secrets check flags a breach of the project rule "use `SUPABASE_SECRET_KEY` only through `admin.ts`" in a development script. CI was green before both changes.
- **Affected location:**
  - `scripts/site-dev.mjs:149` with `scripts/check-secrets.mjs`. CI's `app` job runs `pnpm check` first.
  - `scripts/db-concurrency.mjs:100-101` with `supabase/migrations/0137_guest_orders_server_only.sql`. CI's `database` job has a step called "Parallel order submissions".
  - `.github/workflows/deploy.yml:97`, the "CI has not passed" gate.

**Description.** CI fails in two places:
- **Secrets check.** `pnpm check:secrets` exits 1: "scripts/site-dev.mjs:149 uses SUPABASE_SECRET_KEY outside packages/database/src/admin.ts". The Phase L development script passes the local stack's key to a local dev server. It is not a leaked secret, but the check fails, so the build and every end-to-end test are skipped.
- **Concurrency test.** `pnpm db:concurrency` fails with "permission denied for function place_order". Migration 0137 removed anonymous access to `api.place_order` (guest orders now go through the server). The concurrency script still orders as `anon`, and it has not changed since the initial commit.

Deploy refuses any commit whose CI run is not green.

**Evidence.** Output of the audit run: `check:secrets: 1 problem(s)`, and `# first error: permission denied for function place_order / not ok - 20 identical submissions all succeed`. `information_schema.role_routine_grants` for `api.place_order` lists only `postgres` and `authenticated`.

**Reproduction steps.** Run `pnpm check:secrets` and `pnpm db:concurrency` against the local stack.

**Expected behaviour.** Both pass, and CI is green.

**Actual behaviour.** Both fail, so Deploy cannot start (launch gate G-2).

**Business impact.** No release can reach staging or production.

**Recommended fix.**
- Read the key through an allowed path, or mark the line as an allowed local-only use with a reason, following the check's own convention.
- Change the concurrency script to call `api.place_guest_order` as `service_role` (the real guest path), or to place orders as signed-in customers.
- Add a last-unit contention case to the script while it is being changed. It does not test that today.

**Testing required.** Both commands exit 0, and a CI run on the branch is green end to end.

<a id="mak-004"></a>
### MAK-004: No hosted environment exists, and the release, restore and rollback paths have never run

- **Severity:** High (launch gate)
- **Category:** Infrastructure
- **Status:** Confirmed.
- **Classification:** **Environmental / launch gate.** Not a code defect. These are the open launch gates G-1 to G-10 that LAUNCH_READINESS already lists.
- **Affected location:**
  - `packages/config/src/deployments.ts:17-18` has `STAGING_PROJECT_REF = null` and `PRODUCTION_PROJECT_REF = null`;
  - `supabase/config.jsonc` still holds placeholder project refs;
  - `main` is still `87a13cc Initial commit`, nine commits behind `predeploy-hardening`;
  - `apps/web/src/content/legal.ts:40-42,141-142` keeps Privacy and Terms marked `placeholder: true`.

**Description.** These paths are written, but none has ever run against real infrastructure:
- the Deploy workflow;
- pg_cron → Vault → the email function;
- SMTP on port 465;
- Turnstile with the server key;
- Vercel production builds;
- the restore drill (G-3) and rollback rehearsal (G-8).

The legal pages are drafts.

**Evidence.** The files above. KNOWN_ISSUES R-32 still says "CI has never run".

**Expected behaviour.** Staging and production projects exist. A full release, a restore from backup and a rollback have each been rehearsed. The legal text is final.

**Actual behaviour.** None of these has happened.

**Business impact.** The first real deploy would also be the first test of the whole delivery chain, with customers watching.

**Recommended fix.**
1. Create the projects and run `scripts/set-project-refs.mjs`.
2. Merge to `main` through a pull request with green CI.
3. Release to staging and run the launch-day checklist there.
4. Do G-3 (restore) and G-8 (rollback) before taking real orders.
5. Finalise Privacy and Terms (LAUNCH_READINESS §5).

**Testing required.** The launch gates G-1 to G-10 in `docs/LAUNCH_READINESS.md`, recorded with dates.

<a id="mak-005"></a>
### MAK-005: Admin → Orders shows an empty list for past days, and drops orders once more than 200 parts exist; the export is incomplete too

- **Severity:** High
- **Category:** Business logic / API
- **Status:** Confirmed: code read and reproduced on local data.
- **Classification:** **Confirmed defect.** The page offers a date filter and an export of "every page", but returns the wrong rows for that date.
- **Affected location:**
  - `apps/web/src/lib/admin/orders.ts:190-197` (`listOrders`);
  - `apps/web/src/app/admin/(console)/orders/page.tsx`;
  - `api.division_orders`;
  - `components/admin/orders/order-export.ts`.

**Description.**
- The page asks `division_orders` for every part placed **since** the start of the chosen day, with `limit: 200` and no end date.
- The function returns open parts first and then the newest, cut at 200.
- The browser then keeps only the chosen day's rows.

For any past day followed by more than 200 parts, all 200 returned rows are newer than that day, so the day shows empty. Today has the same problem once it passes 200 parts: the earliest finished orders disappear. The tab counts and the CSV export ("every page") use the same cut rows, and no "showing 200 of N" notice appears. (ADR-132 fixed the Dashboard figures, but not this page.)

**Evidence.**
```ts
const { data, error } = await client.rpc("division_orders", { p: { since: since.toISOString(), limit: 200 } });
```
`division_orders({since: '2026-12-23T06:00Z', limit: 200})` returned 200 rows, **none** from 23 December. That day had 316 parts, and 922 were placed after it.

**Reproduction steps.** Admin → Orders → choose 23 December. The list is empty.

**Expected behaviour.** The chosen day's orders, all of them, with paging. The export includes every row.

**Actual behaviour.** An empty or partial list and an incomplete export, with no warning.

**Business impact.**
- Staff cannot look up yesterday's orders for disputes, refunds or no-shows.
- Bookkeeping exports are silently incomplete.
- In a busy week, this happens from the first day.

**Recommended fix.**
- Add `until` to `division_orders` and pass the end of the chosen day.
- Page with a cursor, or return `total` and `truncated` and show "showing N of M".
- Build the export on the server by paging through every row.

**Testing required.**
- pgTAP: with more than 200 parts after day D, day D's parts are returned.
- End-to-end: open a past day; the export row count equals the day's count.

<a id="mak-006"></a>
### MAK-006: A refund that failed at the card provider can be paid out twice, and the provider's next success is then refused forever

- **Severity:** High. It becomes Critical when online card payment is switched on.
- **Category:** Business logic / Financial
- **Status:** Confirmed (reproduced).
- **Classification:** **Confirmed defect.** Breaks the invariant that refunds never exceed the payment, which the database's own trigger `check_refund_total` enforces, and leaves the webhook permanently failing.
- **Affected location:**
  - `private.refund_excess`, which leaves `failed` refunds out of the amount already committed;
  - `api.settle_refund` (0119), which checks only `status = 'failed'`, with no capacity check and no dispute check;
  - `private.check_refund_total`, the deferred trigger;
  - `api.record_refund_attempt`.

**Description.**
- When a refund through the card provider ends `failed`, the next order change (a part cancelled, an item taken out, a paid order released) queues that amount again inside a new refund.
- Staff can still "give back another way": settle the original failed refund in cash, because `settle_refund` never compares the payment amount with what is already committed.
- When the provider then pays the new refund, the success event breaks the refund-total trigger. The webhook answers 500 on every retry, so the database never learns the money went out.

**Evidence** (rolled back):
1. Payment $50.00. Part A ($12.00) cancelled, refund R1 `failed`.
2. Cancelling part B made `refund_excess` queue **$50.00**, which includes A's $12.00 again.
3. `settle_refund(R1, cash)` succeeded, so `refund_committed` = **$62.00 on a $50.00 payment**.
4. The provider's success for the $50.00 then failed at commit: `MAKOLA_INVALID_INPUT: refunds (6200 cents) exceed the payment (5000 cents)`.

**Related race.** If a provider-side refund cancels a queued refund while the sweep is sending it, `record_refund_attempt` can overwrite `canceled` with `failed`. That invites the same counter settlement.

**Reproduction steps.** As above (pgTAP-style script; see the payments section of the coverage).

**Expected behaviour.** The total of committed refunds never exceeds the payment, a failed refund is either retried or settled but never both, and webhook successes always apply.

**Actual behaviour.** The customer receives $12.00 extra, and Finance and Payments attention show a refund stuck as "requested".

**Business impact.** Direct financial loss, wrong Finance figures, and a webhook failing permanently.

**Recommended fix.**
- `refund_excess` should count failed refunds that are not yet settled or replaced, or link a re-queue to the failed refund it replaces.
- `settle_refund` should lock the payment and refuse when `refund_committed + amount > payment`, and refuse on a disputed payment.
- `record_refund_attempt` should never move a `canceled` or `succeeded` refund to `failed`.

**Testing required.** pgTAP:
- failed → order change → settle, with no capacity overrun and the webhook success still applied;
- settle refused on a disputed payment.

<a id="mak-007"></a>
### MAK-007: When staff switch off one option of a dish, every customer with that option in their cart is blocked from checkout, and nothing says why

- **Severity:** High (lost orders during service)
- **Category:** Frontend / Business logic
- **Status:** Confirmed in code. Not run in a browser, because that needs a cart submission.
- **Classification:** **Confirmed defect.** FR-C-13 requires that "lines that become unavailable … are flagged in the cart and at checkout". Sold-out variants already are; a switched-off option is not.
- **Affected location:**
  - `apps/web/src/lib/cart/cart.ts:99-108` (`checkModifiers`, used by `checkLine` and `viewCart`);
  - `apps/web/src/lib/catalogue/catalogue.ts` (`getModifierGroupsFor` keeps unavailable options);
  - `private.resolve_cart`, which raises `MAKOLA_ITEM_UNAVAILABLE: line % has an unavailable modifier`.

**Description.** `checkModifiers` builds its set of known options from every option and never looks at `isAvailable`:

```ts
const known = new Set(groups.flatMap((g) => g.options.map((o) => o.id)));
if (selected.some((id) => !known.has(id))) return "That choice is not available.";
```

- A cart line with a switched-off option still shows normally, priced.
- At checkout, `quote_cart` fails and the whole page shows "Checkout is not available – Something in your order is no longer available."
- The cart marks no line, so the customer must guess or empty the cart.
- `POST /api/cart` with `add` also accepts an unavailable option. Only the item dialog prevents it.

**Reproduction steps.**
1. Add a dish with option X.
2. In Admin, mark option X unavailable.
3. Open checkout.

**Expected behaviour.** The line is flagged, for example "Fish is sold out – choose another", or dropped with a notice, the way sold-out items already are. The rest of the cart can be ordered.

**Actual behaviour.** Checkout is blocked for the whole cart with a generic message.

**Business impact.** Orders are lost exactly when options sell out, which is mid-service.

**Recommended fix.**
- Treat `!o.isAvailable` as invalid in `checkModifiers`.
- Have `viewCart` return per-line problems and show them on the line.
- Have `checkoutCart` leave such lines out and name them.

**Testing required.**
- A unit test of `checkModifiers` with an unavailable option.
- End-to-end: switch an option off, then check that the cart flags the line and checkout of the rest works.

<a id="mak-008"></a>
### MAK-008: A supervisor can void, alone, a sale whose goods were already handed over unpaid, so the debt disappears from the Unpaid list and the takings

- **Severity:** High
- **Category:** Business logic / Fraud
- **Status:** Confirmed (reproduced).
- **Classification:** **Requirements gap: flagged for the owner.** FR-P-21 lets supervisors void unpaid till orders with a reason, and does not say whether this includes goods already handed over at the counter. Rated High for the risk. If the owner confirms it is intended, it becomes a design decision, and second-person approval for write-offs is still recommended.
- **Affected location:**
  - `api.place_order`, which creates `counter_handover` groups as `completed` with no payment;
  - `api.pos_void_unpaid`, which does not refuse completed groups;
  - `apps/web/src/components/pos/PosRegister.tsx` (about line 503);
  - `private.transition_fulfillment`, where `require_payment_before_handover` is checked only for `pickup`.

**Description.**
- When any outlet in the till cart cannot record payment, the till uses `placeOrder` instead of the paid-first `sell_at_counter`.
- The goods are handed over (group `completed`), and the order sits as unpaid.
- A `pos_supervisor`, who holds `pos.order.void_unpaid`, can then void it with a free-text reason. No second person is needed and stock does not come back.
- The Store's `require_payment_before_handover = true` does not apply to counter handover.

**Evidence** (rolled back): Store `counter_handover` order placed by a cashier → group `completed`, payment `unpaid`, 0 payments → voided by a supervisor alone → payment `voided`, group still `completed`, stock not returned.

**Expected behaviour.** Under Q-22, handed-over orders stay on the Unpaid list until paid. A void applies only to a sale that has not happened.

**Actual behaviour.** Goods leave, and one person erases the debt. Only the audit log records it.

**Business impact.** Theft or shrinkage that cash-ups never show.

**Recommended fix.**
- Refuse `pos_void_unpaid` when any group is `completed`.
- Write-offs should need a second-person approval and get their own "written off" status, with stock and takings consequences shown.
- Optionally refuse `counter_handover` in `place_order` unless a tender is recorded in the same transaction.

**Testing required.** pgTAP: voiding an order with a completed counter-handover group raises `MAKOLA_TRANSITION_NOT_ALLOWED`.

---

## 6. Medium-priority issues

<a id="mak-009"></a>
### MAK-009: A scheduled pickup time is not checked against the slots offered: it skips the last-order cutoff and prep time and can be 14 days ahead

- **Severity:** Medium
- **Category:** Business logic / API
- **Status:** Confirmed (reproduced)
- **Classification:** **Confirmed defect** for the cutoff and prep time: the database accepts times its own `pickup_times` rules refuse, against the "database decides" principle. **Flagged for review:** whether the server's 14-day horizon or the page's 3-day horizon is the intended one.
- **Affected location:**
  - `private.resolve_cart`, the "hours, pause and cutoff" block;
  - `apps/web/src/lib/checkout/actions.ts:111,133-137,161-166`, where `when` is a plain form field;
  - `api.pickup_times`.

**Description.** For a scheduled group the server checks only three things: the time is between now and now + 14 days, the outlet is open at that instant, and ordering is not paused. The cutoff check runs only for ASAP orders. Nothing requires:
- `scheduled_for ≥ now + prep_minutes_max`;
- the 15-minute slot grid;
- the 3-day horizon the page offers.

Editing the hidden `when` field therefore places orders after the cutoff, with a promise shorter than the prep time, or up to 14 days ahead. Guests can do this too. Till scheduled orders behave the same way.

**Evidence** (rolled back):
- With the Kitchen closing in 10 minutes, `pickup_times` returned `{"asap": false, "slots": []}` and an ASAP quote raised `MAKOLA_OUTLET_CLOSED`.
- The same order with `scheduled_for = now() + 3 min` was **placed** and released to the kitchen with a 30-minute prep estimate.
- A Store order 13 days ahead at 12:07, which is not a slot, was accepted and held.

**Reproduction steps.** On checkout, change `when` to an ISO time 3 minutes away, then submit.

**Expected behaviour.** The server accepts only times that `pickup_times` would offer.

**Actual behaviour.** Any time within opening hours in the next 14 days is accepted.

**Business impact.**
- Orders arrive after the cutoff, and customers are promised times the kitchen cannot meet.
- Far-future orders lock in prices and promo codes and hold stock (MAK-010).

**Recommended fix.** Write one shared predicate, for example `private.pickup_slot_ok(dl, ts)`, used by both `pickup_times` and `resolve_cart`. It should check: at least now + prep, aligned to 15 minutes, within the same horizon, and the outlet open. Whether it must also be open at `ts − prep` is the owner's decision, because a Sunday 11:00 slot is currently released at 10:30, before opening.

**Testing required.** pgTAP:
- now + 3 minutes → refused;
- a time off the slot grid → refused;
- 13 days ahead → refused;
- a slot returned by `pickup_times` → accepted.

<a id="mak-010"></a>
### MAK-010: One unpaid guest order can make tracked Store items look sold out for up to 14 days

- **Severity:** Medium
- **Category:** Business logic / Abuse
- **Status:** Mechanism confirmed. Abuse at scale is potential.
- **Classification:** **Design decision with an abuse risk: flagged for review.** Taking stock when the order is placed is deliberate (pay at pickup, ADR-052/§7.4). The risk is a consequence of that choice, not a coding error.
- **Affected location:** `api.place_order` (inventory step), `private.apply_movement`, `private.order_limits`.

**Description.**
- Pay-at-pickup orders deduct tracked stock as soon as they are placed.
- One order can carry 40 lines of 99 each.
- The limits are 8 orders per contact per hour, 10 per IP address per hour, and 40 guests per location per 10 minutes.
- With MAK-009, the order can be scheduled 13 days ahead and sits `held`, off the kitchen display until 4 hours before pickup, while the stock shows as gone online.

**Evidence.** Bottled water on hand went from 48 to 0 after one guest order for 48 units scheduled 13 days ahead. The group was `held/scheduled`.

**Expected behaviour.** A single unpaid order cannot remove an item from sale for days.

**Actual behaviour.** It can, and staff only notice if they look at held orders.

**Business impact.** A competitor or bot can empty the online Store without paying.

**Recommended fix.**
1. Fix MAK-009 first.
2. Cap the online quantity per tracked item.
3. Require pay-now above a threshold, or for scheduled Store orders.
4. Show held orders that hold stock in Admin, with a review flag for large guest orders.

**Testing required.** pgTAP covering the quantity caps, and a check that held orders holding stock appear in Admin.

<a id="mak-011"></a>
### MAK-011: Taking a missing item out of an order and then cancelling the part puts the missing units back into stock

- **Severity:** Medium
- **Category:** Business logic / Inventory
- **Status:** Confirmed (reproduced)
- **Classification:** **Confirmed defect.** ADR-090 says items taken out are not put back into stock because they were not there; cancelling afterwards puts them back.
- **Affected location:**
  - `api.remove_order_item`, which by design writes no stock movement;
  - the cancel loops in `private.transition_fulfillment`, `private.customer_cancel`, `api.pos_void_unpaid` and `private.cancel_unpaid_card_order`. Each returns the full `reason = 'sale'` quantity and ignores `order_item_removals`.

**Description.** All four cancel paths give back what was sold, not what was sold minus what was taken out as missing.

**Evidence.** Store chin-chin on hand 42 → an order for 3 brings it to 39 → the packer takes out 2 as missing, still 39 → a manager cancels the part, and on hand becomes **42** (a return of 3). It should be 40.

**Expected behaviour.** On hand ends at 40.

**Actual behaviour.** On hand ends at 42, so the ledger overstates stock by 2.

**Business impact.** Phantom stock, which means online overselling of items already known to be missing.

**Recommended fix.** Return `sale quantity − removed quantity` per order item through one shared helper used by all four paths.

**Testing required.** Extend pgTAP 39: remove 2 of 3, cancel, and assert on hand rises by 1.

<a id="mak-012"></a>
### MAK-012: Store groceries cancelled as "Not collected" never go back into stock

- **Severity:** Medium
- **Category:** Business logic / Inventory
- **Status:** Confirmed (reproduced)
- **Classification:** **Requirements gap: flagged for the owner.** The behaviour follows ADR-052 ("stock is not returned, because the food was made"), which was written for the Kitchen before the Store existed. Whether packaged Store goods should return to stock is an owner decision.
- **Affected location:** `private.expire_uncollected`; also `counter_refund_order` and `record_counter_refund`.

**Description.** ADR-052 decided "stock is not returned, because the food was made". That rule was written for the Kitchen before the Store existed. Uncollected Store parts are packaged goods that go back on the shelf, yet no return movement is written. Counter refunds never offer to put returned Store goods back into stock either.

**Evidence.** A Store order for 3 left on hand at 39. Both parts were made ready, with `ready_at` set back 3 hours, and `expire_uncollected()` ran: the Store part became `cancelled / Not collected` and on hand **stayed 39**. A manual cancel would have returned 3.

**Expected behaviour.** Packaged goods come back into stock.

**Actual behaviour.** The ledger stays low.

**Business impact.** Goods on the shelf show as low or sold out online, and every count produces unexplained gains.

**Recommended fix.** For tracked offerings, or by a per-division setting, write `return` movements when a part is not collected. Add a "return to stock" choice on counter refunds.

**Testing required.** pgTAP: an uncollected Store part restores stock; an uncollected Kitchen part does not.

<a id="mak-013"></a>
### MAK-013: A shelf count during trading wipes out units already sold to orders that have not been packed yet

- **Severity:** Medium
- **Category:** Business logic / Inventory
- **Status:** Confirmed in code (unambiguous)
- **Classification:** **Requirements gap: flagged for the owner.** `count_stock` does exactly what the stock ADR says ("the number on the shelf; the difference becomes one count movement"). The problem comes from how that rule interacts with Store orders that are taken from stock at placement but packed later.
- **Affected location:** `api.count_stock`; `components/admin/stock/StockPanel.tsx:194` (label "On the shelf").

**Description.** Stock comes off when an order is placed, but Store goods stay on the shelf until they are packed. `count_stock` applies `counted − on_hand` and makes no allowance for open sale lines.

Example:
1. 10 are on the shelf and 3 are in open orders, so the system says 7.
2. A count of 10 sets the system to 10.
3. After packing, the shelf holds 7 while the system still says 10.

**Expected behaviour.** The expected shelf quantity is `on_hand + open, not-yet-handed-over sale quantities`, and the difference is posted against that.

**Actual behaviour.** Every count taken during trading hours overstates stock.

**Business impact.** Overselling.

**Recommended fix.** Compute the shelf expectation in `count_stock`, or in the panel, and show "N in open orders".

**Testing required.** pgTAP: an open order for 3, then a count of 10, leaves on hand at 7.

<a id="mak-014"></a>
### MAK-014: The cloud's sync ingest can count a stock movement twice, or edit and erase movements without adjusting stock levels [Phase L]

- **Severity:** Medium
- **Category:** Database integrity
- **Status:** Potential. Unambiguous in code, but not reproduced (it needs a site identity).
- **Classification:** **Potential defect [Phase L].** It contradicts ADR-133 §7: levels are counted from the movement ledger.
- **Affected location:** `api.sync_ingest`, then `sync.apply_row`, then `sync.after_ingest`.

**Description.**
- **Double counting.** Duplicates are detected by `event_id` only. When the same movement arrives under a new event id (a re-capture or replay), `apply_row` does nothing, but `after_ingest` still adds its quantity to `inventory_levels`.
- **Edits and deletions.** `update` and `delete` events on `inventory_movements` are accepted. The append-only trigger is bypassed, and levels are not adjusted.
- **Site side is safe.** The site side de-duplicates by movement id (`sync.applied_movements`); the cloud side does not.

**Expected behaviour.** Movements are insert-only, and levels change only when a row is really inserted.

**Actual behaviour.** Levels can drift from the ledger.

**Business impact.** Wrong stock after replays.

**Recommended fix.** In the cloud, accept only `insert` for movements, and adjust levels only when `insert … on conflict do nothing returning` returns a row.

**Testing required.** pgTAP 73:
- the same movement under two event ids changes levels once;
- update or delete events for movements are rejected.

<a id="mak-015"></a>
### MAK-015: "Prices changed" asks the customer to confirm a new total, even when a sold-out item was silently dropped from the order

- **Severity:** Medium
- **Category:** UX / Business logic
- **Status:** Confirmed in code
- **Classification:** **Confirmed defect.** FR-C-19 (confirm a changed total) is met, but FR-C-13 (flag lines that became unavailable before the order is placed) is not.
- **Affected location:**
  - `apps/web/src/lib/checkout/checkout.ts:138-171`;
  - `lib/cart/cart.ts` (`viewCart` drops sold-out lines);
  - `lib/checkout/actions.ts:154,186-195`;
  - `components/checkout/CheckoutForm.tsx:786-805`.

**Description.** If an item sells out between loading the page and submitting, the order is rebuilt without it. The dialog says only "Your total is now X (it was Y)". Pressing Place Order continues without the item, and the cart then loses that line.

**Expected behaviour.** The dialog names the removed or changed lines.

**Actual behaviour.** It shows the total only.

**Business impact.** Customers arrive expecting an item that was never ordered.

**Recommended fix.** Compare the submitted line set with the quoted one, and return a distinct state, for example "X is sold out and was removed".

**Testing required.** End-to-end: set stock to 0 after checkout loads, and assert the dialog names the item.

<a id="mak-016"></a>
### MAK-016: The supplier pay run can record a payment of twice the invoice when the same invoice is listed twice in different letter case [in progress]

- **Severity:** Medium (money records)
- **Category:** Security / Business logic
- **Status:** Confirmed (reproduced)
- **Classification:** **Confirmed defect [in progress].**
- **Affected location:** `api.pay_suppliers` (migration 0147); `private.juuid`.

**Description.** The duplicate check counts distinct raw id strings, but `juuid` accepts ids in any letter case. The same delivery written once in lower case and once in upper case passes the check. "Left to pay" is calculated before any insert, so the delivery is paid twice. The server action blocks this route, because its id pattern is lower-case only, but a direct API call with the staff member's own session works.

**Evidence.** A delivery total of $50.00 and nothing paid, then `pay_suppliers` with amount $100.00 and the id given in both cases. The result was `{"paid": 2}`, `delivery_paid` = **$100.00**, status `paid`.

**Expected behaviour.** "Listed twice" is refused, and payments never exceed what is owed.

**Actual behaviour.** A 200% payment is recorded.

**Business impact.** Someone with `inventory.pay` can record, for example, $100 cash paid against a $50 invoice and keep the difference. The invoice then drops out of the pay run.

**Recommended fix.** De-duplicate on the parsed ids, and recompute what has been paid inside the insert loop. Apply the same id de-duplication in `receive_delivery` and `save_purchase_order`.

**Testing required.** pgTAP:
- a duplicate id in different case → `MAKOLA_INVALID_INPUT`;
- the sum of payments never exceeds `total_cents`.

<a id="mak-017"></a>
### MAK-017: The pay run rewrites invoice totals without an audit entry and can mark an invoice "paid" with nothing paid [in progress]

- **Severity:** Medium
- **Category:** Business logic / Audit
- **Status:** Confirmed (reproduced)
- **Classification:** **Confirmed defect [in progress].** Every other change to a delivery goes through `audit_delivery`.
- **Affected location:** `api.pay_suppliers`, second loop. `update stock_deliveries set total_cents = …` runs before `continue when v_part <= 0`, and so before `audit_delivery` is called.

**Description.**
- Every invoice in the batch has its total overwritten with the value the browser sent, as long as that value is at least what has already been paid.
- Invoices that receive no part of the payment get no audit row.

**Evidence.** Invoice A had a total of $80.00 and nothing paid. A batch of $50.00 was sent for invoice B (total $50.00) together with invoice A at a total of $0. Invoice A ended with `total_cents = 0`, status `paid`, $0 paid. Its audit trail shows only "received" and "checked ($80.00)".

**Expected behaviour.** Every change to a total is audited, with before and after values.

**Actual behaviour.** A supplier debt can be written off without a trace.

**Business impact.** Unrecorded write-offs, and supplier balances you cannot trust.

**Recommended fix.** Audit every total change whether or not the invoice receives part of the payment. Refuse to lower a known total through this function; send corrections through `check_delivery`.

**Testing required.** pgTAP: one audit row for each total changed in a batch.

<a id="mak-018"></a>
### MAK-018: A staff refund of one order part can swallow the automatic refund for a part cancelled later

- **Severity:** Medium
- **Category:** Business logic / Financial
- **Status:** Confirmed (reproduced)
- **Classification:** **Confirmed defect.** ADR-090 says the customer pays only for the rest, and `order_due_cents` already leaves out staff refunds for this reason; `refund_excess` does not.
- **Affected location:** `private.refund_excess`, compared with `private.order_due_cents`, which deliberately leaves out `kind = 'staff'` refunds.

**Description.** `refund_excess` counts staff refunds as already given back, so cancelling another part afterwards refunds nothing.

**Evidence.** Payment $50.00, with part A $10.00 open and part B $40.00 completed:
1. A manager refunds B in full ($40.00, a staff refund).
2. A is then cancelled, and `refund_excess` returned **$0**. The customer pays $10.00 for a part they never got.
3. In the reverse order, the customer gets $50.00.

**Expected behaviour.** $50.00 refunded either way.

**Actual behaviour.** The result depends on the order of operations.

**Business impact.** Customers are short-changed, which leads to complaints and chargebacks.

**Recommended fix.** Leave staff refunds out of the amount `refund_excess` subtracts, as `order_due_cents` does, and keep the cap of `payment − refund_committed`.

**Testing required.** pgTAP for both orderings; each must end at $50.00.

<a id="mak-019"></a>
### MAK-019: "Try again" on a refund turns off the duplicate check that applies after 24 hours

- **Severity:** Medium
- **Category:** Financial
- **Status:** Potential (unambiguous in code)
- **Classification:** **Potential defect.**
- **Affected location:** `apps/web/src/lib/payments/stripe.ts:221`; `api.retry_refund`.

**Description.** The lookup of an existing provider refund by `makola_refund_id` runs only when `attempts > 0` and the refund is more than 23 hours old. `retry_refund` resets `attempts` to 0, so the next send calls `refunds.create` with an idempotency key the provider has already forgotten (they expire after 24 hours). If an earlier attempt did reach the provider but its reply was lost, the customer is refunded twice. The later event is then merged into the same row, so the duplicate never shows.

**Expected behaviour.** Refund sends are never duplicated.

**Actual behaviour.** A duplicate is possible after a manual retry.

**Business impact.** Money paid out twice, invisibly.

**Recommended fix.** Base the lookup on the refund's age, or on an "ever sent" flag, not on `attempts`.

**Testing required.** Unit test of `sendRefund` with `attempts = 0` and age > 23 hours; the list call must happen.

<a id="mak-020"></a>
### MAK-020: Charges kept on uncollected orders are missing from sales, tax and payment figures

- **Severity:** Medium
- **Category:** Business logic / Reporting
- **Status:** Confirmed
- **Classification:** **Conflict between documented rules: flagged for the owner.** ADR-078 counts only handed-over parts as sales. ADR-090 and ADR-103 keep the charge on uncollected parts. Each rule works as written, but together they leave money taken in no sales or tax figure. The owner, with the accountant (Q-04), should decide where kept charges belong.
- **Affected location:** `private.sales_report_for`, where every section filters `g.status = 'completed'`. It feeds Dashboard net sales, Reports and `sales_hours_together`.

**Description.** ADR-090 and ADR-103 keep the charge of a part cancelled as "Not collected" (`charge_kept = true`), because the food was made. Reports count only completed parts. So that money, its sales tax and its payment method line appear only under Cancellations. Finance → Transactions counts the payments, so Reports and Finance cannot agree.

**Evidence.**
- There are 16 local parts with a kept charge.
- On one order, a $1.62 Kitchen part was kept and a $43.37 Store part completed, paid $44.99 in cash. The report's payment lines show only $43.37.

**Expected behaviour.** Kept charges count as revenue, or appear as a separate "kept charges" line with their tax and payment.

**Actual behaviour.** They are dropped.

**Business impact.**
- Cash-ups and payment-method totals do not reconcile with the drawer or the card provider.
- Sales tax collected is under-reported.

**Recommended fix.** Add a "kept charges" figure (net, tax, payments) and include it in the money totals, or count kept-charge parts as sales on `cancelled_at`. Record the choice in ADR-078.

**Testing required.** pgTAP: a paid part resolved as not collected shows in the report's money and payments, matching `finance_transactions` for the day.

<a id="mak-021"></a>
### MAK-021: The Admin product list, product export and category counts silently stop at 1,000 rows

- **Severity:** Medium. It becomes High once the Store catalogue grows.
- **Category:** Performance / Data completeness
- **Status:** Confirmed (code and configuration)
- **Classification:** **Confirmed defect.** The storefront already pages past this limit (`lib/catalogue/catalogue.ts:165`); Admin does not.
- **Affected location:**
  - `apps/web/src/lib/admin/catalogue.ts:266-277` (`listProducts`: no `.range()`, no `.order()`);
  - `products/page.tsx`;
  - `product-export-actions.ts`;
  - `lib/admin/categories.ts:30-36`;
  - `supabase/config.jsonc:22` (`"max_rows": 1000`).

**Description.** The Supabase API returns at most 1,000 rows, and archived offerings count toward that limit. With no sort order, *which* products are missing is arbitrary. The export's audit entry records the cut count as complete. The storefront already pages in chunks of 1,000; Admin does not.

**Expected behaviour.** All products are listed and exported.

**Actual behaviour.** Products beyond 1,000 cannot be found or edited, and there is no error.

**Business impact.** Once the Store passes about 1,000 offerings, archived ones included, products vanish from Admin, exports are incomplete and category counts are wrong.

**Recommended fix.** Page with `.order("id").range()` until a short page comes back, or move these reads to a paged function.

**Testing required.** Seed 1,100 offerings; the page and the CSV must both show 1,100.

<a id="mak-022"></a>
### MAK-022: Releases apply migrations that break the running app, and the documented rollback does not restore it

- **Severity:** Medium
- **Category:** Database / Infrastructure
- **Status:** Confirmed
- **Classification:** **Confirmed defect against the documented rule.** DECISIONS line 1011 and ARCHITECTURE §9 require migrations to stay backward compatible (expand, migrate, contract).
- **Affected location:**
  - `supabase/migrations/0151_one_rewards_programme.sql:443,484` [in progress];
  - the step order in `.github/workflows/deploy.yml`;
  - LAUNCH_READINESS §4.

**Description.** Migration 0151 drops two `api` functions and recreates them with new signatures. Across the repository, 12 migrations drop 19 `api` functions. Deploy runs `db push` first, then the function deploy, the configuration push and the build, which takes minutes:
- **During that window,** the live app calls functions that no longer exist.
- **If the build fails,** the live app stays broken.
- **On rollback,** "Promote the previous deployment" pairs the old app with the new schema.

This contradicts the expand → migrate → contract rule the docs state.

**Expected behaviour.** The old app keeps working until the new one is live.

**Actual behaviour.** Admin features fail during or after a release, and rollback does not fix them.

**Business impact.** Outages during releases, and no rollback you can rely on.

**Recommended fix.** Keep old signatures as thin wrappers for one release and drop them in a later migration. Add a CI check that runs the previous release's RPC calls against the new schema.

**Testing required.** Run the previous commit's end-to-end suite against a database migrated to HEAD.

<a id="mak-023"></a>
### MAK-023: Seven end-to-end test projects never run in CI, including Finance, the pay run and the Dashboard

- **Severity:** Medium
- **Category:** QA / Infrastructure
- **Status:** Confirmed
- **Classification:** **Test-process gap (improvement).** These are not product defects.
- **Affected location:** the `--project=` list in `.github/workflows/ci.yml` compared with `playwright.config.ts`.

**Description.** These projects are never run: `ask`, `assets`, `dashboard`, `finance`, `pay-run`, `products-bulk` and `room-checks`. A further one, `payments`, is excluded with a documented reason (it needs payment keys). The CI header claims the Admin sections are covered.

**Expected behaviour.** Every project runs in CI, or its exclusion is documented.

**Actual behaviour.** Money and Dashboard screens can regress while CI stays green.

**Business impact.** Undetected regressions in money handling.

**Recommended fix.** Add the seven projects to CI, or document why each is left out.

**Testing required.** A CI run lists all projects.

<a id="mak-024"></a>
### MAK-024: Unexpected server errors leave no trace and raise no alert

- **Severity:** Medium
- **Category:** Observability
- **Status:** Confirmed
- **Classification:** **Improvement opportunity.** Observability.
- **Affected location:**
  - 25 server-action modules, for example `lib/admin/asset-actions.ts:105` and `lib/pos/actions.ts` (`failure()`), plus the staff, stock, catalogue, display and customer-auth actions;
  - `instrumentation.ts`;
  - `global-error.tsx` and the `*/error.tsx` boundaries.

**Description.**
- Errors without a `MAKOLA_*` code become a generic "Something went wrong" message, with no log line. Only the finance and order actions log anything.
- Nothing calls `Sentry.captureException`.
- Sentry is optional: with no `NEXT_PUBLIC_SENTRY_DSN`, it is off.
- The error screens never report client errors.
- The payment webhook and sweep log through `console.error` only.

**Expected behaviour.** Unexpected failures are logged, without personal data, and alert someone.

**Actual behaviour.** Staff see vague errors, and operators see nothing.

**Business impact.** A bad migration or a database fault goes unnoticed until people complain.

**Recommended fix.**
- Log the default branch with its error code.
- Call `captureException` there and in the error boundaries.
- Make a Sentry DSN required in production.

**Testing required.** Force a SQL error in one function and see a Sentry event.

<a id="mak-025"></a>
### MAK-025: The order-email function is outside every automated check, and its dependencies are unpinned or unaudited

- **Severity:** Medium
- **Category:** Backend / Dependencies
- **Status:** Confirmed. The advisory status is potential.
- **Classification:** **Improvement opportunity / test gap.**
- **Affected location:** `supabase/functions/notify-outbox/index.ts:22-23`, `render.ts`.

**Description.**
- It is not type-checked: it is Deno code outside the TypeScript projects.
- It has no tests: nothing references `renderEmail`.
- CI starts Supabase without the edge runtime, and Deploy only verifies the SMTP login.
- `jsr:@supabase/supabase-js@2` floats, with no lock file.
- `npm:nodemailer@6.9.16` is pinned outside the pnpm lock file, so `pnpm audit` does not check it. Check it against current security advisories.

**Expected behaviour.** The function is type-checked, tested and locked like the rest.

**Actual behaviour.** Confirmation, ready and adjustment emails can break with no signal.

**Business impact.** Customers silently stop receiving order emails.

**Recommended fix.**
- Add a `deno.json` and a lock file.
- Add unit tests for `render.ts`.
- Add a CI job that serves the function against Mailpit.
- Upgrade nodemailer to a current, supported release.

**Testing required.** The new CI job sends an order email to Mailpit and checks its content.

<a id="mak-026"></a>
### MAK-026: Retried sync uploads can overwrite newer data with older data, and one rejected event stalls all uploads [Phase L]

- **Severity:** Medium
- **Category:** Database integrity / Reliability
- **Status:** Potential (clear from the code)
- **Classification:** **Potential defect [Phase L].** ADR-133 §2 promises that events are never dropped and are applied in order.
- **Affected location:** `api.sync_ingest`, `sync.apply_row`, `sync.pending_upload`, `api.site_retry_uploads`.

**Description.**
- **Old data overwrites new.** `aggregate_version` is stored but never compared, so every upsert is blind. Rejected events are skipped, so later versions apply first. A manual retry then sends the older version, which overwrites the newer one.
- **Temporary failures become permanent.** Every error except a foreign-key violation becomes a permanent `rejected`, including deadlocks and lock timeouts.
- **One rejection stalls everything.** When a parent order is rejected, its children come back `deferred`, and every later round stops at the same event.
- **Failures cleared too early.** `site_retry_uploads` marks failures resolved before they have been replayed.

**Expected behaviour.** Versions are ordered, temporary errors are retried, and dependent events are held per aggregate.

**Actual behaviour.** The cloud and the shop drift apart silently.

**Business impact.** Stale order and payment state in cloud reports, and an upload backlog.

**Recommended fix.**
- Apply an event only when its version is newer than the last one applied.
- Treat SQLSTATE 40001, 40P01 and 55P03 as `deferred`.
- Hold back the dependants of a rejected event.
- Mark failures resolved only after they apply.

**Testing required.**
- Apply v1, then v2. Reject v1 and retry it: the cloud keeps v2.
- An injected deadlock comes back `deferred`.

<a id="mak-027"></a>
### MAK-027: A stolen or compromised shop server cannot be cut off from Admin while it holds open orders [Phase L]

- **Severity:** Medium
- **Category:** Security / Operations
- **Status:** Confirmed in code
- **Classification:** **Confirmed defect [Phase L].** KNOWN_ISSUES R-35 promises instant revocation.
- **Affected location:**
  - `api.set_site_status` raises `MAKOLA_IN_USE` when suspending a site with open orders;
  - `devices/page.tsx` hides `site_server` devices;
  - `ShopServer.tsx` has no Revoke button.

**Description.** The only emergency stop is calling `api.revoke_device` directly. KNOWN_ISSUES R-35 promises instant revocation.

**Expected behaviour.** A Revoke or emergency-stop button that works even when the site holds open orders, with those orders handed back to the cloud.

**Actual behaviour.** Admin has no button.

**Business impact.** A stolen server keeps syncing, and with MAK-001 and MAK-002 that is severe.

**Recommended fix.** Add the button. Also add a runbook step to reset all staff passwords and authenticators.

**Testing required.** End-to-end: revoke an active site that holds open orders; the next `sync_hello` returns `DEVICE_REVOKED`.

<a id="mak-028"></a>
### MAK-028: A staff password can be changed without the current password, two-step sign-in, or an unlocked till

- **Severity:** Medium
- **Category:** Security
- **Status:** Potential (confirmed in code; not run, because it needs a sign-in)
- **Classification:** **Potential defect.** It needs one dynamic check against Supabase Auth.
- **Affected location:** `apps/web/src/lib/auth/staff-actions.ts` (`changeStaffPassword`); `components/staff/pages.tsx:81-84`.

**Description.** The action calls `requireStaff({ allowPendingMfa: true, allowPasswordChange: true })` and then `updateUser({ password })`. It never checks `session.must_change_password`; only the page redirects. Server actions are public POST endpoints, so the page's redirect is not a defence. The action also ignores the till's idle lock. Someone at a locked till could change the cashier's password and unlock with the new one. Whether Supabase Auth refuses the change at the first sign-in step when an authenticator exists is unverified.

**Expected behaviour.** This action works only while `must_change_password` is set. A separate "change my password" action asks for the current password, refuses a locked till and requires two-step sign-in where it is required.

**Actual behaviour.** Any staff session can change its password through this action.

**Business impact.** Accounts can be taken over from a borrowed or locked session.

**Recommended fix.** As described under expected behaviour.

**Testing required.** End-to-end: posting the action with `must_change_password = false` is refused, and posting it from a locked till session is refused.

<a id="mak-029"></a>
### MAK-029: The order link in emails shows "page not found" to account holders who are signed out

- **Severity:** Medium
- **Category:** UX
- **Status:** Confirmed
- **Classification:** **Improvement opportunity.** KNOWN_ISSUES R-39 covers the guest case.
- **Affected location:** `apps/web/src/app/landing/orders/[ref]/page.tsx` (`notFound()`); `supabase/functions/notify-outbox/render.ts:100`.

**Description.** A customer who ordered while signed in and opens the email on another device, or after their session has expired, gets the global 404 page. KNOWN_ISSUES R-39 covers guests only.

**Expected behaviour.** "Sign in to see this order", with a return path to the order. That reveals nothing, because it would show for any order reference.

**Actual behaviour.** A bare 404.

**Business impact.** Confused customers and support calls.

**Recommended fix.** When there is no session and no guest cookie, render a sign-in prompt instead of calling `notFound()`.

**Testing required.** End-to-end: open the order link signed out, sign in, and land on the order.

<a id="mak-030"></a>
### MAK-030: The menus never say online ordering is paused or has no slots; customers find out at checkout

- **Severity:** Medium
- **Category:** UX
- **Status:** Confirmed
- **Classification:** **Confirmed defect.** FR-C-04 requires "a notice when ordering is paused or past the last-order cutoff".
- **Affected location:** `components/kitchen/*` and `components/store/*`. Only `CheckoutPage` reads `pickup_times`.

**Description.** The header's "Open now · until 9:00 PM" comes from opening hours alone. When a manager pauses online ordering, or the cloud pauses it after losing contact with a shop server (R-140), or no slots remain, customers can still fill a cart. They learn at checkout that "Online ordering is closed".

**Expected behaviour.** A banner on the menu, or Add disabled.

**Actual behaviour.** Customers fill a cart they cannot check out.

**Business impact.** Frustrated customers and abandoned carts.

**Recommended fix.** Read `api.pickup_times` on the menu and shelf pages and show a banner such as "Online ordering is paused – order at the counter or call".

**Testing required.** Pause ordering in Admin and check that the menu shows the banner.

<a id="mak-031"></a>
### MAK-031: When the catalogue cannot be loaded, the shop looks empty and every product page answers 404

- **Severity:** Medium
- **Category:** Frontend / Reliability
- **Status:** Confirmed
- **Classification:** **Improvement opportunity** (reliability).
- **Affected location:** `components/store/load.ts` (`loadStore`) and `components/kitchen/KitchenMenu.tsx` (`loadMenu`). Each catches the error and returns an empty list. `app/store/products/[slug]/page.tsx` then calls `notFound()`.

**Description.** During a database outage or a slow response:
- customers see "Nothing in this category" or an empty menu;
- every product address answers HTTP 404;
- search engines record real products as missing;
- the `error.tsx` screens never run.

**Expected behaviour.** "Menu temporarily unavailable", with HTTP 503.

**Actual behaviour.** An empty shop with 404s.

**Business impact.** Customers believe the shop has nothing, and search ranking suffers.

**Recommended fix.** Let the error reach `error.tsx` for products and the main shelves, or render an explicit unavailable state with a 503. Keep the silent fallback for banners and adverts only.

**Testing required.** Point the database URL at a dead port and expect the error screen or a 503.

<a id="mak-032"></a>
### MAK-032: The Finance code window is enforced only in the app, not in the database (accepted risk R-129)

- **Severity:** Low (accepted risk)
- **Category:** Security
- **Status:** Confirmed. Recorded as an accepted risk in KNOWN_ISSUES R-129 (first raised as PENTEST_REPORT Finding 3).
- **Classification:** **Design decision / accepted risk (R-129).** Listed so the owner can re-confirm the acceptance; not counted as a defect.
- **Affected location:** `private.require_finance`; `apps/web/src/lib/admin/finance-lock*.ts`.

**Description.** The "enter your code shortly before viewing Finance" control lives only in the web app. The database functions check `finance.manage` and two-step sign-in, but not a recent code. Anyone holding the staff member's session can call the finance functions directly. MAK-047 adds that a malformed setting turns the lock off.

**Expected behaviour.** The database refuses finance reads without a recent code verification.

**Actual behaviour.** Only the app refuses them.

**Business impact.** Weaker protection of money data than the docs describe.

**Recommended fix.** Record the code verification time on the session family, and check it in `require_finance` when the setting is on.

**Testing required.** pgTAP: finance functions are refused when the code is older than the window.

<a id="mak-033"></a>
### MAK-033: A whole-order refund is split across cancelled parts by their original totals, so the report misattributes it

- **Severity:** Medium (counter refunds are live at launch)
- **Category:** Reporting
- **Status:** Confirmed (reproduced)
- **Classification:** **Likely defect.** Confirm against ADR-078's rule for splitting whole-order refunds; the split currently includes parts that owe nothing.
- **Affected location:** `private.sales_report_for`, refunds section: `split_cents(r.amount_cents, r.totals)` over raw part totals, cancelled parts included, when `fulfillment_group_id` is null.

**Description.** A refund recorded against the whole order is split by each part's original total, including parts that were cancelled.

**Evidence.** A whole-order counter refund of $43.37 on an order with a completed $43.37 Store part and a cancelled $1.62 Kitchen part. The report put **$41.81** against completed sales and $1.56 against "other". The Store-only report showed a $41.81 refund.

**Expected behaviour.** The whole $43.37 goes against the completed part.

**Actual behaviour.** It is split across both parts.

**Business impact.** "After refunds" is wrong, and refunds are misattributed between divisions.

**Recommended fix.** Weight the split by what remains refundable per part, or always record the part on refunds.

**Testing required.** pgTAP: cancel and refund one part, then refund the rest as a whole order; the completed part gets 100%.

---

## 7. Low-priority issues

The fields are shorter here than in the sections above, but every issue keeps the same structure.

### MAK-034: A refund made in the card provider's dashboard puts a finished order back to "owed"

- **Severity:** Low
- **Category:** Business logic
- **Classification:** Confirmed defect
- **Location:** `private.order_due_cents`, which adds back every refund except `kind = 'staff'`, including `provider` refunds. Also `PosOrders.tsx:163`.
- **Description and evidence:** A $10 refund made in the dashboard, on an order paid $50 by card, made `order_due_cents` return $10. The till then offered "Take payment $10" and accepted it (reproduced).
- **Expected:** The amount due stays at 0.
- **Actual:** The order shows $10 owed.
- **Impact:** A customer could be asked to pay again.
- **Fix:** Treat `provider` refunds like `staff` refunds, unless they are tied to a cancellation.
- **Test:** pgTAP: after a dashboard refund, the amount due is 0.

### MAK-035: Refund status from the provider has no ordering guard, except for "sent"

- **Severity:** Low
- **Category:** Financial
- **Classification:** Potential defect
- **Location:** The refund branch of `api.apply_payment_event`, and `api.record_refund_attempt`.
- **Description:** A delayed "succeeded" event overwrites a newer "failed", or a refund cancelled locally after settlement. There is no comparison of event times.
- **Expected:** Older events are ignored.
- **Actual:** The last event to arrive wins.
- **Impact:** A refund can show as paid when the customer was never paid.
- **Fix:** Store `provider_state_at` and ignore older events. Raise an alert when an event would leave a refund that was `canceled` or replaced.
- **Test:** pgTAP with events applied out of order.

### MAK-036: Disputes and chargebacks never reach payment status or the Finance figures

- **Severity:** Low
- **Category:** Finance
- **Classification:** Improvement opportunity
- **Location:** `refresh_payment_status`, `finance_transactions`, `finance_overview`.
- **Description:** A lost chargeback leaves the order "paid" and the money counted as income. Disputes do appear in Payments attention.
- **Expected:** A lost chargeback reduces income or flags the order.
- **Actual:** Finance is not affected.
- **Impact:** Finance overstates income.
- **Fix:** Subtract withdrawn dispute funds, or flag the order.
- **Test:** pgTAP with a lost dispute.

### MAK-037: Rejected payment events and webhooks that keep failing are not shown to staff

- **Severity:** Low
- **Category:** Operations
- **Classification:** Improvement opportunity
- **Location:** `payments_attention`; the `payment.event_rejected` audit entry.
- **Description:** A rejected success event leaves the payment `pending`. The sweep re-checks it every 2 minutes forever: the customer has been charged, the order is never released, and nobody is told.
- **Expected:** The failure is visible to staff.
- **Actual:** It appears only in the audit log.
- **Impact:** Orders that are paid but stuck.
- **Fix:** List rejected events and repeated webhook 500 responses in Payments attention.
- **Test:** pgTAP: a rejected event appears in `payments_attention`.

### MAK-038: The order page calls the card provider on every refresh while a payment is pending

- **Severity:** Low
- **Category:** Performance and reliability
- **Classification:** Improvement opportunity
- **Location:** `app/landing/orders/[ref]/page.tsx:31-40`; the page refreshes every 15 s (`OrderView.tsx:280`); the provider client allows 2 retries with a 20 s timeout (`stripe.ts:36`).
- **Description:** When the provider is slow, a page load can block for about 60 s. Every open tab calls the provider every 15 s.
- **Expected:** A slow provider does not hold up the page.
- **Actual:** The page waits for the provider each time.
- **Impact:** Slow or failed order pages during a provider incident.
- **Fix:** Use a short timeout with no retries on this path, and throttle calls per payment.
- **Test:** A unit test of the timeout settings.

### MAK-039: Full payment sweeps run inside webhook and staff requests

- **Severity:** Low
- **Category:** Performance
- **Classification:** Improvement opportunity
- **Location:** The webhook (`route.ts:40`), `refundOrder`, `removeItem`, `retryRefund`.
- **Description:** Each runs `runPaymentSweep()`, which makes up to 40 provider calls one after another.
- **Expected:** A request sends only its own refund.
- **Actual:** It runs the whole sweep.
- **Impact:** Webhook timeouts and slow staff actions.
- **Fix:** Send only the refund that was just queued.
- **Test:** A unit test that counts provider calls per request.

### MAK-040: Online payment methods are not limited to cards

- **Severity:** Low
- **Category:** Configuration risk
- **Classification:** Improvement opportunity
- **Location:** `ensurePaymentIntent` (`automatic_payment_methods`).
- **Description:** If a delayed method such as a bank transfer is switched on in the provider's dashboard, an order can be released to the kitchen days late.
- **Expected:** Card-only payment, as designed.
- **Actual:** Whatever the dashboard enables.
- **Impact:** Late releases of orders.
- **Fix:** Set `payment_method_types: ['card']` (wallets still work), or refuse release after expiry.
- **Test:** A unit test of the payment intent parameters.

### MAK-041: A broken payments job is invisible to the health check, and the restore runbook is wrong about its secrets

- **Severity:** Low (Medium once card payments are on)
- **Category:** Reliability
- **Classification:** Confirmed defect: the docs do not match the scripts.
- **Location:** `private.kick_payments_sweep`, `api.health`, `scripts/deploy-notifications.mjs:116-141`, LAUNCH_READINESS §3.
- **Description:**
  - The job returns quietly when its Vault secrets are missing, so `api.health` reports the jobs as fine.
  - The runbook says the next Deploy writes the payment secrets again, but Deploy writes only the notification secrets.
- **Expected:** A broken sweep shows in the health check, and the runbook matches the scripts.
- **Actual:** Only a banner in Admin shows it.
- **Impact:** Unpaid card orders never expire and refunds are never sent.
- **Fix:** Have Deploy write the payment secrets, add the job to `api.health`, and correct the doc.
- **Test:** With the secrets missing, the health check fails.

### MAK-042: The backup runbook assumes product photos are inside database backups

- **Severity:** Low
- **Category:** Infrastructure
- **Classification:** Confirmed documentation defect
- **Location:** LAUNCH_READINESS §3.
- **Description:** Database backups and point-in-time recovery hold only the metadata of Storage files, not the files themselves. A restored project would have no photos and no invoice files. Failing over to a restored project also needs a code change, because the project ref is pinned in `deployments.ts`.
- **Expected:** A restore brings back photos and invoices.
- **Actual:** The files would be missing.
- **Impact:** Photos and invoice files lost after a restore.
- **Fix:** Back up Storage separately, and document how long a failover takes.
- **Test:** Include Storage in the restore drill (G-3).

### MAK-043: The public health endpoint scans the whole job history on every call

- **Severity:** Low
- **Category:** Performance
- **Classification:** Improvement opportunity
- **Location:** `api.health`, which reads `cron.job_run_details` (primary key index only; EXPLAIN shows a sequential scan over 23,646 rows locally).
- **Description:** The endpoint needs no authentication, is served on 5 hosts and has no rate limit.
- **Expected:** A cheap check.
- **Actual:** A full scan per call.
- **Impact:** Load that anyone can trigger.
- **Fix:** Check a heartbeat row instead, or cache the result for 30 s.
- **Test:** EXPLAIN shows an index or a constant lookup.

### MAK-044: Admin polling repeats heavy server work in every open tab

- **Severity:** Low
- **Category:** Performance
- **Classification:** Improvement opportunity
- **Location:** `components/admin/orders/LiveOrders.tsx:63`; the notifications bell (`loadNotifications` → `attentionParts` in `lib/admin/dashboard-server.ts:174-225`).
- **Description:**
  - The orders list refreshes the whole page every 15 s, even while realtime is connected.
  - The bell loads full stock levels, the finance overview, the pay run, maintenance and devices, only to show counts.
- **Expected:** Light counts.
- **Actual:** Full page loads.
- **Impact:** Database load grows with every open tab.
- **Fix:** Skip the poll while realtime is connected, and add one counts-only function for the bell.
- **Test:** Measure queries per minute with 5 open tabs.

### MAK-045: Cart pricing queries the database once per item, and the label sheet once per asset

- **Severity:** Low
- **Category:** Performance
- **Classification:** Improvement opportunity
- **Location:** `lib/cart/cart.ts:114-116` (3 queries per distinct item, on every cart request and at checkout; the batched `getModifierGroupsFor` already exists); `lib/admin/asset-checks-server.ts:41-48` (up to 50 calls one after another).
- **Description:** Both make one round trip per item where one batched call would do.
- **Expected:** Batched reads.
- **Actual:** One query per item.
- **Impact:** Slower carts as they grow.
- **Fix:** Use the batched functions.
- **Test:** Count queries for a 10-line cart.

### MAK-046: The privacy notes overstate how much the error reporter removes

- **Severity:** Low
- **Category:** Privacy
- **Classification:** Confirmed defect: the docs do not match the code.
- **Location:** LAUNCH_READINESS:135; `lib/observability/sentry-options.ts:23`.
- **Description:** The docs say names, emails, phones and addresses are removed. The code removes only emails. Exception messages, for example Postgres key-violation details, can carry phone numbers or names.
- **Expected:** The notes and the code agree.
- **Actual:** Phone numbers and names can reach the error reporter.
- **Impact:** Personal data in a third-party service, against the notice.
- **Fix:** Scrub phone and name patterns, or correct the text.
- **Test:** A unit test of `scrubText` with a phone number.

### MAK-047: A malformed Finance code setting silently turns the lock off

- **Severity:** Low
- **Category:** Configuration and security
- **Classification:** Confirmed defect: it fails open.
- **Location:** `lib/admin/finance-lock.ts:2-4`; `readServerEnv`.
- **Description:** A value such as `MAKOLA_FINANCE_CODE_MINUTES=15m` or `abc` means no lock, with no warning.
- **Expected:** Startup fails.
- **Actual:** The lock is off.
- **Impact:** A typo removes the control.
- **Fix:** Validate the setting in the server environment schema.
- **Test:** A unit test of the environment schema with a malformed value.

### MAK-048: The checkout name fields allow a name the database refuses

- **Severity:** Low
- **Category:** Validation mismatch
- **Classification:** Confirmed defect
- **Location:** `CheckoutForm.tsx:611,614` (first and last name up to 60 characters each, joined into up to 121); the database allows 120.
- **Description:** Two 60-character names produce "Some details are not valid" with nothing marked (reproduced).
- **Expected:** The form's limits match the database, or the error is shown on the field.
- **Actual:** A generic error.
- **Impact:** Rare failed checkouts.
- **Fix:** Limit each field to 59 characters, or show the error on the field.
- **Test:** End-to-end with two 60-character names.

### MAK-049: Rows are locked in different orders in different functions, so deadlocks are possible

- **Severity:** Low
- **Category:** Database reliability
- **Classification:** Potential defect, contrary to KNOWN_ISSUES §Deadlocks ("locks taken in id order", "order rows before group rows").
- **Location:**
  - `private.transition_fulfillment` and `api.remove_order_item` lock the group before the order; the cancel paths lock the order first.
  - `transfer_stock` and `undo_transfer` lock stock by item first; `place_order` locks by stock room, then item.
- **Description:** Two of these running at the same moment can each wait for the other.
- **Expected:** No deadlocks.
- **Actual:** One side can fail with error 40P01.
- **Impact:** Occasional "cancel failed" or staff errors. No data corruption.
- **Fix:** Use one lock order everywhere.
- **Test:** A two-session script with `pg_sleep`.

### MAK-050: After a network error, checkout says "Nothing was charged" even when the order went through

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity
- **Location:** `lib/checkout/actions.ts:176-191`; `checkout.ts:347`; `CheckoutPage.tsx:103` (a new idempotency key on every reload).
- **Description:** Retrying from the same form is safe. Reloading the page creates a second order.
- **Expected:** An "unknown outcome" message.
- **Actual:** A message saying nothing was charged.
- **Impact:** Duplicate orders.
- **Fix:** Show a separate message for an unknown outcome, and look up recent orders before inviting a reload.
- **Test:** End-to-end with a simulated timeout.

### MAK-051: Anyone can block device pairing for the whole business

- **Severity:** Low
- **Category:** Security (availability)
- **Classification:** Known risk (R-65): flagged for review.
- **Location:** `api.device_pair`, open to anonymous callers, with one shared counter of 30 failures per 10 minutes.
- **Description:** Three junk codes a minute keep pairing blocked indefinitely.
- **Expected:** The limit applies per client.
- **Actual:** One limit for everyone.
- **Impact:** No new tills or screens can be paired, for example on launch day.
- **Fix:** Route pairing through the server with a per-client limit, and keep a higher shared ceiling.
- **Test:** pgTAP: one client's failures do not block another client.

### MAK-052: The per-address limits trust a header the client can set, outside Vercel [Phase L]

- **Severity:** Low
- **Category:** Security
- **Classification:** Potential defect (shop-server mode only)
- **Location:** `lib/auth/request.ts` (`clientIpHash`).
- **Description:** On Vercel the header is overwritten. The shop server has no reverse proxy defined, so the per-address limits on sign-in, unlock and pairing could be bypassed there. The per-username limits still apply.
- **Expected:** The address comes only from a trusted proxy.
- **Actual:** The first value of `x-forwarded-for` is trusted.
- **Impact:** Weaker brute-force limits on a shop server.
- **Fix:** Configure the trusted proxy hop per deployment.
- **Test:** A unit test with a spoofed header in site mode.

### MAK-053: Reward points can be adjusted by hand without a limit [in progress]

- **Severity:** Low
- **Category:** Financial control
- **Classification:** Improvement opportunity / control design.
- **Location:** `api.adjust_reward_points` (0151).
- **Description:** It needs `customers.manage` at any outlet. Each call allows ±100,000 points, with unlimited calls. It is audited and needs the authenticator code.
- **Expected:** A cap.
- **Actual:** No cap.
- **Impact:** Discounts can be created freely.
- **Fix:** Add a daily cap, and a second approver above a threshold.
- **Test:** pgTAP: a call over the cap is refused.

### MAK-054: A customer's "Spent" figure ignores removals and refunds and counts open orders

- **Severity:** Low
- **Category:** Business logic
- **Classification:** Likely defect
- **Location:** `api.staff_customer` (raw part totals); order history is capped at 500 with no notice.
- **Description:** The figure is a raw sum of part totals.
- **Expected:** Money actually kept.
- **Actual:** An overstated figure.
- **Impact:** Misleading customer value.
- **Fix:** Use `groups_net` minus refunds, and add a truncation flag to the history.
- **Test:** pgTAP with a refunded order.

### MAK-055: Bulk actions and exports stop silently at their limits

- **Severity:** Low
- **Category:** UX and data
- **Classification:** Confirmed defect: success is reported for partial work.
- **Location:**
  - `setProductsStatus` (`catalogue-actions.ts:416`, `.slice(0, 200)`);
  - `exportCustomers` (10,000 rows);
  - `setProductSoldOut` (one call per outlet, so not atomic).
- **Description:** Choosing more than 200 products changes only the first 200, and reports success.
- **Expected:** An error, or batching.
- **Actual:** Partial changes reported as complete.
- **Impact:** Products left in the wrong state.
- **Fix:** Refuse over the limit or batch, and make "sold out" one function call.
- **Test:** An end-to-end test with 250 products selected.

### MAK-056: Deleting a category linked from an advert raises a raw error [in progress]

- **Severity:** Low
- **Category:** Backend
- **Classification:** Confirmed defect
- **Location:** `api.delete_category` (does not check `adverts.link_category_id`, whose foreign key has no `ON DELETE` rule; 0152).
- **Description:** The in-use check misses adverts, so the delete fails at the foreign key.
- **Expected:** "In use by an advert".
- **Actual:** A generic error (23503).
- **Impact:** A confusing error for staff.
- **Fix:** Add adverts to the in-use check.
- **Test:** pgTAP.

### MAK-057: Delivery cost corrections leave no history

- **Severity:** Low
- **Category:** Audit
- **Classification:** Improvement opportunity
- **Location:** `api.check_delivery`; `private.audit_delivery` (the before value is always null).
- **Description:** Edited unit costs feed transfer costing and purchase-order costs with no record of what changed.
- **Expected:** Before and after values recorded.
- **Actual:** Only the new value.
- **Impact:** Cost history that cannot be traced.
- **Fix:** Audit cost changes with their before values.
- **Test:** pgTAP.

### MAK-058: A kitchen display can lose its pairing 24 hours after a token rotation whose reply was lost

- **Severity:** Low
- **Category:** Reliability
- **Classification:** Potential defect
- **Location:** `lib/kds/actions.ts` (`deviceBoard`); `api.device_rotate_token`; `private.require_device`.
- **Description:** If the reply is lost, or two tabs share one cookie, the screen is left with a token that is valid only as the "previous" one. `rotate_due` reads false, so after 24 hours the screen shows "unpaired" in the middle of service.
- **Expected:** The screen recovers by itself.
- **Actual:** A manager has to pair it again.
- **Impact:** A display drops out during service.
- **Fix:** Report `rotate_due` whenever a request authenticates with the previous token.
- **Test:** Rotate, keep using the old token, and assert `rotate_due` is true.

### MAK-059: The shop server's token is never rotated [Phase L]

- **Severity:** Low
- **Category:** Security
- **Classification:** Improvement opportunity
- **Location:** `apps/sync/src/cloud.ts`; `sync_hello`.
- **Description:** The token is valid until revoked and is kept in `/etc/makola/site.token`.
- **Expected:** Periodic rotation.
- **Actual:** No rotation.
- **Impact:** A copied backup stays usable.
- **Fix:** Return `rotate_due` from `sync_hello`; the agent rotates and rewrites the file in one step.
- **Test:** pgTAP and an agent unit test.

### MAK-060: Header search shows at most 40 results, Enter opens no results page, and "nothing found" always points to the Kitchen

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity. The Kitchen link shown on the Store host is a minor defect.
- **Location:** `app/landing/_components/HeaderControls.tsx` (`MOST = 40`); `MarketChrome.tsx:97`; `/store/search` is not linked anywhere; `/api/search` sends the whole catalogue to the browser.
- **Description:** Beyond 40 matches the rest cannot be reached, and a failed grocery search sends customers to the Kitchen menu.
- **Expected:** A "see all results" link, and an empty-state link for the right division.
- **Actual:** As described above.
- **Impact:** Products customers cannot find.
- **Fix:** Link to the Store's search page on Enter or beyond 40 matches, and match the empty-state link to the host.
- **Test:** End-to-end with 60 matches.

### MAK-061: Order history shows only the last 5 orders, and customers cannot edit their name or phone

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity
- **Location:** `components/customer-auth/pages.tsx` (`recentOrders`, `p_limit: 5`).
- **Description:** There is no full order list and no profile edit.
- **Expected:** A paged order list.
- **Actual:** The last 5 only.
- **Impact:** Older receipts out of reach, and more support requests.
- **Fix:** Add `/account/orders` with paging.
- **Test:** End-to-end with 12 orders.

### MAK-062: "Cancel order" has no confirmation and no pending state

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity. The double-tap result is a potential defect.
- **Location:** `components/checkout/OrderView.tsx:500-508`.
- **Description:**
  - One tap cancels for good.
  - A double tap may show "cancel failed" after a success.
  - The "until 3:45 PM" deadline has no date.
- **Expected:** A confirmation step and a disabled button while it works.
- **Actual:** Neither.
- **Impact:** Accidental cancellations.
- **Fix:** Use `ConfirmDialog` and a pending state, and show the date when it is not today.
- **Test:** End-to-end double tap.

### MAK-063: The hero video ignores the reduced-motion setting and has no pause control

- **Severity:** Low
- **Category:** Accessibility
- **Classification:** Confirmed defect against UI_UX §2.1 ("all transitions and animations are disabled" under reduced motion).
- **Location:** `app/landing/_components/HeroVideo.tsx`.
- **Description:** It loops and autoplays with no control (WCAG 2.2.2).
- **Expected:** It stays paused under reduced motion.
- **Actual:** It plays.
- **Impact:** An accessibility failure.
- **Fix:** Skip `start()` when the user prefers reduced motion.
- **Test:** Playwright with `reducedMotion: 'reduce'`.

### MAK-064: On narrow screens, the legal pages' brand and Back links have no accessible name

- **Severity:** Low
- **Category:** Accessibility
- **Classification:** Confirmed defect (axe `link-name`, serious, at 390 px)
- **Location:** `components/legal/ReaderFrame.tsx:32-48`; `legal.module.css:541-544` (`display: none`).
- **Description:** On `/faq`, `/terms` and `/privacy`, the hidden text leaves both links without a name.
- **Expected:** Named links.
- **Actual:** No name.
- **Impact:** Screen-reader users cannot tell what the links do.
- **Fix:** Use visually hidden text, or `aria-label`.
- **Test:** Run axe at 390 px.

### MAK-065: The sign-up form clears on error, and the return path is lost on sign-up and password reset

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity
- **Location:** `components/customer-auth/forms.tsx`.
- **Description:** A CAPTCHA failure or a short password wipes the name and email. A guest who creates an account from checkout ends up on `/account`, not back at checkout.
- **Expected:** Entries kept, and a return to the page they came from.
- **Actual:** Entries cleared, and the account page.
- **Impact:** Lost sign-ups.
- **Fix:** Return the entered values and pass `next` through.
- **Test:** End-to-end.

### MAK-066: Unavailable cart lines are hidden but stay in the cart, unnamed and impossible to remove

- **Severity:** Low
- **Category:** UX
- **Classification:** Confirmed defect against FR-C-13 ("the customer must remove them").
- **Location:** `lib/cart/cart.ts` (`viewCart`); `CartButton.tsx:226`.
- **Description:** The lines still count toward the line limit and come back without notice.
- **Expected:** Named lines with a Remove button.
- **Actual:** "Some items can't be ordered right now."
- **Impact:** "Your cart is full" with a short visible cart.
- **Fix:** List the removed lines by name, or prune them.
- **Test:** End-to-end.

### MAK-067: "Review Order" in the price-changed dialog reloads the page and drops what was typed

- **Severity:** Low
- **Category:** UX
- **Classification:** Improvement opportunity
- **Location:** `CheckoutForm.tsx:796-799` (`window.location.reload()`).
- **Description:** The reload clears the typed details and the promo code.
- **Expected:** Details and promo code kept.
- **Actual:** Both cleared.
- **Impact:** Friction at checkout.
- **Fix:** Use `router.refresh()`.
- **Test:** End-to-end.

### MAK-068: Staff session records are never purged

- **Severity:** Low
- **Category:** Database
- **Classification:** Improvement opportunity
- **Location:** `private.staff_sessions` (1,546 rows locally); `private.staff_session_families` (1,955 rows).
- **Description:** Neither table has a retention job.
- **Expected:** Old rows are removed.
- **Actual:** Unbounded growth.
- **Impact:** Slow growth that affects every session check.
- **Fix:** Add both tables to the daily purge.
- **Test:** pgTAP for the purge.

### MAK-069: Transport security is incomplete outside production

- **Severity:** Low
- **Category:** Infrastructure
- **Classification:** Improvement opportunity
- **Location:** `next.config.ts` (HSTS only when `MAKOLA_APP_ENV=production`, without `includeSubDomains` or preload).
- **Description:** Staging sends no HSTS header.
- **Expected:** HSTS on every hosted environment.
- **Actual:** Production only.
- **Impact:** Weaker protection for the staging hosts.
- **Fix:** Send HSTS on staging too, and consider `includeSubDomains` once every subdomain is HTTPS.
- **Test:** Check the response headers.

---

## Informational items

| ID | Item | Classification |
|---|---|---|
| MAK-070 | Purchasing has no separation of duties. `division_manager` can raise a purchase order, receive it and pay it; two-step sign-in is required but never a second person. | Design decision: flagged for the owner |
| MAK-071 | Ledger traceability gaps. `cancel_delivery` writes stock movements with no link to the delivery. Nothing stops `on_hand` changing without a movement (the end-to-end tests do this). `inventory_levels.reserved` is unused. A quantity of 100,000 fails with the misleading "more than zero" message. | Improvement opportunity |
| MAK-072 | Cashiers and Kitchen staff (`customers.view`) can page through every customer's email address and phone number. | Design decision (ADR-072, accepted pentest item I-2): re-confirm |
| MAK-073 | The "Ask" button with a sparkle icon is a page search. It runs only in the browser and leaks nothing. | Improvement: relabel or hide |
| MAK-074 | "Orders" on the Dashboard counts orders placed; on Reports it counts orders handed over. | Improvement: label the difference |
| MAK-075 | Preview deployments on `*.vercel.app` let one host serve both customers and staff, through a cookie. | Design decision (preview only): keep real data off previews |
| MAK-076 | "Soon" placeholders: Delivery and Pay online at checkout; Admin modules; printers on the Devices page. | Design decision (roadmap): owner to confirm for launch |
| MAK-077 | Dead code: `components/store/StoreHome.tsx`, `CategoryMenu.tsx` and `StoreSearch.tsx` are not imported anywhere. | Improvement opportunity |
| MAK-078 | Products left over from interrupted end-to-end runs ("Kelewele my2…", "Test rice my…") are visible on the local storefronts. | Environmental |
| MAK-079 | The account page hard-codes `America/Chicago` (`pages.tsx:150,236`). It is right for the one location today. | Improvement opportunity |
| MAK-080 | Every page renders on the server for each request, because of the per-request CSP nonce, so menus get no CDN caching. Email throughput is 20 per minute from the queue and 100 auth emails per hour for the project. | Design consequence: monitor after launch |
| MAK-081 | `zod` is declared in `apps/web` but never imported. GitHub Actions are pinned by tag, not by commit. CI builds with the development environment, so production-only code paths are covered by unit tests alone. | Improvement opportunity |
| MAK-082 | Three pgTAP tests (`06` #1, `55` #2, `58` #1) fail locally because of a custom role `kk` created on 26 December. The tests list every role that holds a permission. | Environmental. These tests also assume no custom roles exist; consider limiting them to system roles. |

---

## 8. Missing or incomplete functionality

### Genuine gaps against Makola's own requirements or promises

- **Printing (M3b).** `route_print_jobs` is a stub and no print-job tables exist. The kitchen display uses the browser's print dialog, and the till gives no customer receipt, printed or emailed. This is known and planned. Make sure the launch-day manual fallback (ADR-039) covers receipts.
- **Customer data deletion.** The privacy notice promises deletion on request, but no anonymisation or deletion tool exists (roadmap M3.2, Q-11, pentest L-4). This is a legal launch gate together with the final legal text (MAK-004).
- **Notices on the menu when ordering is paused or past the cutoff:** FR-C-04 (MAK-030).
- **Flagging and removing unavailable cart lines:** FR-C-13 (MAK-007, MAK-015, MAK-066).
- **An emergency stop for a shop server:** R-35 (MAK-027).
- **Credential lifetime limit on a shop server.** Q-29 is listed in ADR-133 as not built (MAK-001).

### Optional enhancements, not defects

Suggested, not required:
- a full order history and profile editing for customers (MAK-061);
- search beyond 40 results (MAK-060);
- separation of duties in purchasing (MAK-070);
- a reconciliation job comparing stock levels with the ledger (MAK-071).

Planned and shown as "Soon": delivery, online card payment at launch, supplier and asset extras.

---

## 9. Business logic and workflow findings

| Workflow | Result |
|---|---|
| Product → storefront → cart → checkout → order → stock | **Sound at the core.** Prices, tax, promo codes and points are decided by the database; idempotency holds; the last unit cannot be sold twice. **Gaps:** scheduled times (MAK-009); stock held by unpaid orders (MAK-010); unavailable options and lines (MAK-007, MAK-015, MAK-066). |
| Card checkout → payment → confirmation | **Sound.** No charge without an order, no "paid" without the provider, amounts checked, events applied once, late payments refunded. Card payment is switched off for launch. |
| Cancellation → refund → stock | **Defects:** double refunds (MAK-006, MAK-019); a refund withheld (MAK-018); missing units put back into stock (MAK-011). **Owner decision:** uncollected Store goods not returned to stock (MAK-012). |
| Item taken out → refund → stock | Works as ADR-090 says, until the part is cancelled afterwards (MAK-011). |
| Price change → cart → checkout | Prices are re-read on every request and FR-C-19's confirmation works. A sold-out line is dropped silently (MAK-015). |
| Stock adjustment → availability | Correct, with locking. **Owner decision:** counts during trading (MAK-013). |
| Purchase order → delivery → invoice → payment | Correct for single payments. **Defects in the pay run:** paying twice (MAK-016); totals changed without audit (MAK-017). |
| Staff created → role → permission → suspension | **Sound.** Enforced in the database on every call; downgrades take effect at once; the last admin is protected. **Gap:** the shop-server credential leak (MAK-001). |
| Order fulfilment → status → notification | **Sound.** Version checks stop duplicates and the display cannot create orders. **Owner decision:** voiding after counter handover (MAK-008). |
| Dashboard and reports → database totals | Recounted independently and **matched to the cent**. **Owner decision:** kept charges (MAK-020). **Defects:** refund split (MAK-033); the Orders page date filter (MAK-005). |
| Shop server → cloud sync | **Not safe:** MAK-001, MAK-002, MAK-014 and MAK-026. |

---

## 10. Security assessment

**Strong points, verified:**
- **Row-level security** is on every table: all 90 public tables and 13 sync tables. Browser roles can only read tables (`SELECT`); they hold no insert, update or delete grants.
- **Every privileged function** sets an empty `search_path`: 254 `api`, 238 `private` and 22 `sync` functions.
- **The 19 functions open to anonymous callers** each check a token or a device, or return only public data.
- **Staff management** needs a platform permission with two-step sign-in, blocks changes to your own access and protects the last admin.
- **The database drops all grants** on suspension, on a required password change, on a missing session or on missing two-step sign-in.
- **The secret key** is used only in `admin.ts`, after authorization.
- **Cookies** are HttpOnly, and staff cookies are host-only.
- **CSRF and redirects:** the CSRF checks on `/api/cart` hold, and redirect targets are checked.
- **Content Security Policy** uses a per-request nonce with `strict-dynamic`.
- **Payment webhooks** are signature-checked.
- **Devices:** tokens are hashed; revocation is immediate; approvals are single-use and bound to their request.
- **Dependencies:** `pnpm audit` found no known vulnerabilities in production dependencies.

**Weaknesses, in priority order:**
1. **MAK-001 and MAK-002 (Critical):** the shop-server interface. Close or fix it before any cloud deploy.
2. **MAK-028:** password change without the current password.
3. **MAK-027:** no emergency stop for a shop server.
4. **MAK-016 and MAK-017:** pay-run money records.
5. **MAK-051:** pairing can be blocked by anyone.
6. **MAK-052:** client-set address header on the shop server.
7. **MAK-047:** the Finance lock fails open.
8. **MAK-046:** personal data reaching the error reporter.
9. **MAK-025:** the unaudited email dependency.

**Accepted risks to re-confirm:** R-129 (MAK-032), I-2 (MAK-072) and R-65 (MAK-051).

---

## 11. Database and data integrity assessment

- **Constraints and triggers back the critical rules.** Money is in integer cents with total-check triggers. Negative stock is refused. Duplicate invoice numbers are refused. History tables are append-only. Refunds cannot exceed the payment (the backstop trigger). Idempotency is unique per request.
- **Stock reconciliation:** 144 stock rows match the movement ledger exactly. The one stray group of movements comes from cleanup of end-to-end test data (MAK-071).
- **Integrity risks:**
  - stock restored wrongly (MAK-011);
  - stock not restored, by owner decision (MAK-012);
  - shelf counts, by owner decision (MAK-013);
  - sync double counting and blind overwrites (MAK-014, MAK-026);
  - refund capacity (MAK-006);
  - lock ordering (MAK-049).
- **Silent truncation:** `division_orders` (MAK-005); the 1,000-row API limit (MAK-021); the order history cap of 500 (MAK-054).
- **Migrations break backward compatibility** with the running app during releases (MAK-022).
- **Indexes** cover the hot paths: orders by location and time, the fulfilment queue, the email queue, stock movements by item. One gap is the health check's job-history scan (MAK-043).
- **Retention:** staff session tables are never purged (MAK-068).

---

## 12. Performance and scalability assessment

**Today's volumes are handled comfortably.** A 367-day report took about 4 ms on local data, and list functions are bounded.

**What will hurt as Makola grows:**
- per-tab polling in Admin and the bell (MAK-044);
- one query per item in the cart (MAK-045);
- the whole catalogue sent to the browser for search (MAK-060);
- no CDN caching of menus (MAK-080);
- the health check's scan (MAK-043);
- provider calls on every order-page refresh (MAK-038) and full sweeps inside requests (MAK-039);
- email throughput of 20 per minute (MAK-080).

**Volume testing was not done.** Run a load test on staging before launch: checkout bursts, the Admin Orders page with a week of data, and five Admin tabs open.

---

## 13. Testing and build results

| Check | Result |
|---|---|
| Type checks (all packages) | Pass |
| ESLint, Stylelint, Prettier | Pass |
| Unit tests | 1,004 of 1,004 pass |
| Production build | Pass, clean |
| `db:lint` | Pass |
| Database tests | 2,677 of 2,680 pass; the 3 failures are environmental (MAK-082) |
| `check:independence` | Pass |
| `check:secrets` | **Fail** (MAK-003) |
| `db:concurrency` | **Fail**: a test defect after migration 0137 (MAK-003) |
| `pnpm audit --prod` | Clean (MAK-025 for the email function's dependencies) |
| End-to-end tests | Not run during the audit. 61 passed earlier the same day in the till, kitchen display, checkout, Store display and order-parts projects. Seven projects never run in CI (MAK-023). |

**Gaps in test coverage:**
- No test that two buyers compete for the last unit (`db:concurrency` covers duplicate submissions only).
- No tests for the email function (MAK-025).
- No pgTAP tests for:
  - refunds after a failed refund, staff refunds followed by cancellation, and settlement capacity (MAK-006, MAK-018);
  - cancellation after an item was taken out (MAK-011);
  - scheduled-time tampering (MAK-009);
  - shop-server scope and ownership (MAK-001, MAK-002);
  - pay-run duplicates and audit (MAK-016, MAK-017);
  - voiding after counter handover (MAK-008);
  - more than 200 parts after a chosen day (MAK-005);
  - more than 1,000 products (MAK-021).
- Accessibility runs at desktop width only (MAK-064).
- Three pgTAP tests depend on there being no custom roles (MAK-082).

---

## 14. Recommended fixes

### P0: immediate (security, money, launch blockers)

| Order | Issues | Notes |
|---|---|---|
| 1 | MAK-001, MAK-002 | Close the sync interface in the cloud right away (revoke `EXECUTE` from browser roles), then fix the scope and ownership checks. Nothing else depends on this; do it first. |
| 2 | MAK-003 | CI green. This depends on nothing, and everything after it needs it. |
| 3 | MAK-006, MAK-018, MAK-019 | The refund ledger. Required before card payment is switched on, and MAK-018 already applies to staff refunds today. |
| 4 | MAK-005 | Orders page date range and paging. |
| 5 | MAK-016, MAK-017 | Pay-run fixes, before that work is committed. |
| 6 | MAK-008 | An owner decision first. If handover voids are not intended, refuse them. |
| 7 | MAK-004 | Hosted environments, staging release, restore and rollback drills, and the legal text. This needs step 2, and should follow steps 1 to 5 so that what is rehearsed is what launches. |

### P1: before launch

- **Checkout:** MAK-007, MAK-015, MAK-066 (FR-C-13); MAK-030 (FR-C-04); MAK-009 and MAK-010 (scheduled times and stock holding).
- **Stock:** MAK-011.
- **Release safety:** MAK-022 (migration compatibility); MAK-023 (CI projects); MAK-024 (error reporting); MAK-025 (email function).
- **Security:** MAK-028 (password change); MAK-047 (Finance setting).
- **Records and docs:** MAK-021 (1,000-row limit); MAK-041 and MAK-042 (job health and restore runbook); MAK-046 (privacy wording).
- **Owner decisions:** MAK-012, MAK-013 and MAK-020 (with the accountant), MAK-070, MAK-072 and MAK-076.

Order: the checkout items first, because they affect every customer. Then stock, then release safety, which must be in place before the first staging release in P0 step 7.

### P2: shortly after launch

- **Money and reports:** MAK-033, MAK-034, MAK-035, MAK-036, MAK-037, MAK-054, MAK-055.
- **Customer-facing:** MAK-029, MAK-031, MAK-050, MAK-062, MAK-063, MAK-064, MAK-065, MAK-067.
- **Performance:** MAK-038, MAK-039, MAK-043, MAK-044, MAK-045.
- **Database and data:** MAK-048, MAK-049, MAK-056, MAK-057, MAK-068.
- **Devices and security:** MAK-051, MAK-058, MAK-069.
- **The shop-server items, before any shop server is used:** MAK-014, MAK-026, MAK-027, MAK-052, MAK-059.

### P3: future improvements

MAK-040, MAK-053, MAK-060, MAK-061, MAK-071, MAK-073, MAK-074, MAK-075, MAK-077, MAK-079, MAK-080, MAK-081, MAK-082.

---

## 15. Production readiness checklist

**Security**
- [ ] Shop-server interface closed or fixed, with pgTAP tests (MAK-001, MAK-002)
- [ ] If a site was ever registered outside this machine, all staff passwords and authenticators reset
- [ ] Password change requires the current password (MAK-028)
- [ ] Accepted risks R-129, I-2 and R-65 re-confirmed by the owner

**Pipeline and environments**
- [ ] `pnpm check`, `db:test`, `db:lint` and `db:concurrency` green; CI green on the release commit (MAK-003)
- [ ] All end-to-end projects in CI, or their exclusion documented (MAK-023)
- [ ] Staging and production projects created; refs set; merged to `main` (MAK-004)
- [ ] Full staging release with the smoke test, emails delivered, CAPTCHA working and cron jobs running
- [ ] Restore drill including Storage (G-3, MAK-042) and rollback rehearsal (G-8); migrations backward compatible (MAK-022)
- [ ] Sentry DSN set and error logging in place (MAK-024); health check covers the payments job (MAK-041)

**Money**
- [ ] Refund ledger fixes (MAK-006, MAK-018, MAK-019), with pgTAP tests
- [ ] Handover-void decision made and enforced (MAK-008)
- [ ] Kept-charge reporting decided with the accountant (MAK-020); refund split fixed (MAK-033)
- [ ] Pay-run fixes (MAK-016, MAK-017)

**Orders and stock**
- [ ] Orders page shows past days completely and exports every row (MAK-005)
- [ ] Scheduled pickup validated on the server (MAK-009); stock-holding limits decided (MAK-010)
- [ ] Unavailable options and lines flagged (MAK-007, MAK-015, MAK-066); pause and cutoff notice on the menus (MAK-030)
- [ ] Stock restoration after item removal fixed (MAK-011); Store uncollected and count rules decided (MAK-012, MAK-013)

**Customer-facing and legal**
- [ ] Privacy and Terms final; deletion-on-request process in place
- [ ] "Soon" badges at checkout approved for launch (MAK-076)
- [ ] Accessibility fixes (MAK-063, MAK-064); privacy wording matches the error reporter (MAK-046)

**Owner-side launch items already tracked**
- [ ] Real scanner and card machine (M5.6)
- [ ] Catalogue, tax, staff and hours (M5.7)
- [ ] iPhone check of the room-check labels (R-137)
- [ ] Launch gates G-1 to G-10

---

## Final answer

**Is Makola ready to launch and operate in the real world?** Not yet.

The ordering, payment, permission and reporting cores are sound and well tested. The database enforces the rules that matter.

What stands between this code and a safe launch:
- two critical security holes in the committed shop-server interface;
- a red pipeline, and a hosted environment that does not exist yet;
- the Orders page losing past days;
- a handful of reproducible money and stock defects;
- the open launch gates (legal text, restore and rollback drills).

The P0 list in section 14 is short and specific. With it done, the P1 items closed and the checklist above ticked, Makola would be ready for a controlled launch.
