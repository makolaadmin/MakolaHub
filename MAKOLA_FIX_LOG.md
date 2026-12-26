# Makola fix log

Every change made under the remediation brief of 2026-12-26 ("Controlled remediation and production readiness"), with how it was verified. Issues are numbered as in [`MAKOLA_FULL_PROJECT_AUDIT.md`](MAKOLA_FULL_PROJECT_AUDIT.md), which is kept unchanged as the original record.

- **Owner decisions:** [`MAKOLA_OWNER_DECISIONS.md`](MAKOLA_OWNER_DECISIONS.md).
- **Final state:** [`MAKOLA_FINAL_VERIFICATION_REPORT.md`](MAKOLA_FINAL_VERIFICATION_REPORT.md).

Nothing was committed, pushed or deployed.

---

## 0. Starting state and scope

### Repository

- Branch `predeploy-hardening` at `2d41734`, in step with `origin/predeploy-hardening`. `main` is still the initial commit.
- When remediation started, the working tree held 41 modified files and 9 untracked paths (the audit report included). Almost all belonged to an earlier working session, which has since ended:
  - migrations `0151_one_rewards_programme.sql` and `0152_adverts.sql`, both applied to the local database;
  - pgTAP `75_adverts`, and changes to `25`, `28` and `30`;
  - the rewards page, the adverts components and library, and promotions, checkout, till, Kitchen and Store changes;
  - documentation (ADR-135, ADR-136) and the regenerated types and schema snapshot.
- **That work is kept as it is.** No reset, clean, stash, checkout or force-push was used. Files it had already changed were edited here only by appending (ADR-137 in `docs/DECISIONS.md`) or by changing one sentence (the docs listed under each fix). `packages/database/src/types.gen.ts` and `supabase/snapshot/schema.sql` are generated, so they were regenerated from the database as a whole.
- No stash existed.

### What this remediation may change

- New migrations from `0153` and new pgTAP files from `76`. Applied migrations are never edited.
- The scripts and application files a fix names.
- Documentation, by addition or by a sentence that would otherwise be wrong.
- The four `MAKOLA_*` documents.

The read-only reference projects beside this repository were not touched. The landing baselines in `e2e/reference/` were not regenerated.

### Local database

`supabase_db_makola-rev` (port 55322) only. Every migration was dry-run inside a rolled-back transaction before `migration up`.

---

## 1. Exposure review for MAK-001 and MAK-002 (staff credentials and cloud writes through the shop-server interface)

The question: could staff password hashes, two-step secrets or tokens already have reached someone, or could cloud data already have been changed through `api.sync_ingest`?

| Check | Result |
|---|---|
| Hosted Supabase projects | None exist. `STAGING_PROJECT_REF` and `PRODUCTION_PROJECT_REF` are unset and no deploy has ever run, so the sync functions were never reachable from the internet. |
| Deploy pipeline | The branch is pushed to GitHub, but CI is red (MAK-003) and the Deploy workflow refuses a commit whose CI failed. No deployment happened. |
| Sites registered in the local database | 0 rows in `public.sites` at the time of the review. |
| `site.*` and `sync.*` audit rows locally | None (`audit_logs.occurred_at`, actions `site.created`, `site.staff_accounts_sent`, `site.status_changed`). |
| The local second stack (`scripts/site-dev.mjs`) | The earlier session's Phase L tests ran a second local stack, which pulled the **local demo** staff accounts. That data never left this computer. |

**Conclusion.** No real credential was exposed, and no cloud data was changed through this route. **No production rotation is needed,** because there is no production.

- *Optional, local:* the demo staff passwords and authenticators in the local database were copied into the second local stack. If that stack's data volume is kept, reset those demo accounts or remove the volume (`node scripts/site-dev.mjs` documents the stack). Nothing outside the machine is affected.
- *Before any shop server is installed anywhere:* migration 0153 must be live in the cloud first. A site that ever held the old full copy is retired and re-seeded, which replaces its staff copy with the narrower one.

**Containment while fixing.** No hosted environment exists, so no interim revocation of `EXECUTE` was needed. The fix itself (migration 0153) is the containment, and it is in the repository before any deploy can carry the old code.

---

## 2. P0 fixes

### MAK-001, MAK-002, MAK-014: shop-server sync security (migration 0153, ADR-137)

**What changed.** New migration `supabase/migrations/0153_sync_security.sql`:

- **Staff accounts (MAK-001).** `private.staff_auth_rows()` and `private.staff_auth_hash()` are replaced by versions that take the site's location. The new `private.site_staff_users(location)` returns only staff who:
  - are **active**;
  - have a live role or grant that reaches the location (`private.staff_member_grants`, which already leaves out revoked assignments and expired grants);
  - do **not** hold `staff.manage` (platform admins).

  What is sent:
  - auth user rows with every token column set to `''`: confirmation, recovery, re-authentication, email change and phone change. They are blanked, not dropped, because the site applies rows with `jsonb_populate_record`, and Supabase Auth cannot read a null token column.
  - identities of those users only;
  - **verified** authenticators only;
  - profiles.

  `api.sync_hello`, `api.sync_pull` and `api.sync_staff_auth` pass the site's location.
- **Who may register a site is unchanged.** The audit's first recommendation was platform admins only. OFFLINE_FIRST §13 documents "a manager with `devices.manage` and MFA", and `devices.manage` already requires two-step sign-in, so that rule stays. Its consequence is in `MAKOLA_OWNER_DECISIONS.md` (D-5).
- **Cloud writes (MAK-002).** `sync.event_in_scope` is replaced by `sync.ingest_verdict(site, table, op, row)`. It returns null (apply), `duplicate`, or the reason for refusing:
  - payload `owner_site_id` must be the site (as before);
  - every primary-key column must be present;
  - **the stored row is read**: if it exists and is not the site's, the event is refused;
  - a table with `location_id` must include it, with the site's location; `audit_logs` may have none;
  - `division_location_id`, `inventory_location_id`, `order_id` and `fulfillment_group_id` must belong to the site (as before);
  - `reward_ledger` needs an order the site owns;
  - `customers` must carry no `auth_user_id` and no `merged_into_id`;
  - an update or delete that the table's own `reject_change` or `reject_delete` trigger forbids outside sync is refused. The rule is read from the triggers themselves, so it follows them if they change.
  - `notification_outbox` (`sync.outbox_verdict`): only `order_confirmation`, `order_ready`, `order_adjusted` and `pickup_reminder`, for an order the site owns, to that order's contact email. Or `kitchen_missed_order`, for an order part the site owns, to an active kitchen alert recipient of that outlet. Updates may only withdraw, and `sync.after_ingest` withdraws only the email of the order named.
- **Movements counted once (MAK-014).** An insert of a row that already exists, in a table whose rows never change, is answered `duplicate`. It is not applied, and `after_ingest` does not run. A stock movement re-sent under a new event id therefore no longer adds to `inventory_levels` again. Updates and deletes of movements are refused by the rule above.
- `api.sync_ingest` is restated from 0145 with only the verdict call changed. An error while judging an event becomes a refusal with its reason, never an applied event.
- New functions are revoked from `public`, `anon` and `authenticated`. Existing grants on the `api` functions are kept (`create or replace`).

**Docs.**
- ADR-137 added to `docs/DECISIONS.md`.
- ADR-133 point 9 amended.
- One sentence each updated in `docs/SECURITY_AND_PERMISSIONS.md` §11, `docs/OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md` §13.3 and `docs/DATABASE_DESIGN.md` (sync section).

**Verification.**

| Step | Result |
|---|---|
| Dry run in a rolled-back transaction | Applied cleanly. `site_staff_users(location 1)` returned 9 of the local staff. |
| `supabase migration up --local`, `db:types`, `db:snapshot` | Applied and regenerated. |
| `db:lint` | No schema errors. |
| New pgTAP `76_sync_security` (38 tests) | **38/38 pass.** |
| The same 38 tests against the old functions (swapped in inside a rolled-back transaction) | **24 fail**, each one a reproduction of an audit finding: staff of other locations, suspended staff, platform admins, tokens and unverified factors sent; a cloud customer changed or removed; a linked customer created; cloud and own audit rows removed or rewritten; a row with its location left out; another site's row taken over; emails for an unowned order, of a cloud-only kind or to a stranger; points without an order; a movement counted twice, changed or removed. |
| `73_sync_engine` (49 tests, unchanged) | Pass. Registration by a location manager, pairing, pull, ingest and hand-over all work as before. |
| Full `db:test` | 72 files, 2,718 tests. 3 failures (`06` #1, `55` #2, `58` #1), the same as in the audit. They are **environmental**: the local custom role `kk` (see below). |

**Behaviour that changes, on purpose.**
- A platform admin cannot sign in at a shop server. This is the secure default; the owner is asked to confirm it (D-5).
- A till customer edited in the few seconds between upload and the cloud's copy coming back is refused rather than applied. The refusal is kept in `sync.failures`; nothing is dropped.

**Environmental failures (not changed).** Tests `06` #1, `55` #2 and `58` #1 count the roles that hold certain permissions. The local database has a custom platform role `kk` (created 2026-12-26 06:07, 43 permissions, nobody assigned). Re-running the three files with `kk` removed inside a rolled-back transaction gives 90/90, 74/74 and 70/70. The role is your local data and was left in place; delete it in Admin → Staff → Roles, or ignore it, since a fresh database (CI) does not have it.

### MAK-003: CI was red (secrets check and the parallel-order test)

**What changed.**
- `scripts/site-dev.mjs` (the `web` command). The line that hands the local site stack's own key to that stack's dev-server environment now carries the check's reviewed-exception marker, `// check-secrets: allow (...)`, with a comment saying why. It is the same thing CI does when it writes `.env.local` for its local stack. The check itself is unchanged: any other use outside `admin.ts` still fails.
- `scripts/db-concurrency.mjs`:
  - **The guest path.** Guests now order through `api.place_guest_order(payload, null)` as `service_role`, which is what the app's server does after its CAPTCHA check (0137, ADR-130). Anonymous ordering stays closed: no permission was changed to make the test pass. The `null` address means the per-address limit does not apply. The 29 orders stay under the 40-per-10-minutes location ceiling.
  - **New: last-unit contention.** The fixture adds a Store outlet whose shelf holds exactly one bottle of the tracked water. Eight buyers order it at the same moment, and the test checks:
    - exactly one order is placed;
    - the other seven are refused with `MAKOLA_OUT_OF_STOCK`, and with no other error;
    - the shelf ends at 0.
  - **Cleanup** also removes the shelf's movements and level, the Store outlet and the `private.guest_orders` notes.
  - **A setup failure now rolls back.** Before, a failed setup left the transaction open, so the cleanup failed as well.

**Verification.**

| Step | Result |
|---|---|
| `pnpm check:secrets` (on a temporary index with every working-tree file) | ok |
| `pnpm check:independence` (same) | ok |
| `pnpm db:concurrency` | 8/8: 20 identical submissions return one order; 21 orders get consecutive distinct numbers; 8 buyers for the last unit give 1 order and 7 out-of-stock refusals; the shelf ends at 0. |
| Leftovers after the run | None: 0 test locations, shelves, test customers or orphaned guest notes. |

**Still to confirm:** a green CI run on GitHub. That needs a push, which is yours to do.

### MAK-006, MAK-018, MAK-019: refund integrity (migration 0154, ADR-138)

**What changed.**
- `supabase/migrations/0154_refund_integrity.sql`:
  - **`private.refund_committed`** counts `failed` refunds. A refused refund keeps its amount until it is given back another way (ADR-114 point 4). Every "how much more may be given back" check now leaves it out: staff refunds, counter refunds, the order page, the Stripe-dashboard path and the automatic refund. Before, the next order change queued that amount again while staff could still settle it.
  - **`private.refund_excess`** (MAK-018) subtracts the refunds that follow a change, failed ones included. A staff refund counts against it only for what it gave beyond what its own part still costs. A goodwill refund of a collected part no longer swallows the automatic refund of another part, and a goodwill refund of a part that is then cancelled is not paid again. The cap of what the payment still holds is unchanged.
  - **`api.settle_refund`** locks the payment before the refund, the same order the other refund paths use. It refuses when the refunds would no longer fit the payment, or when the money paid out plus this refund would exceed it.
  - **`api.record_refund_attempt`** never turns a `canceled` or `succeeded` refund into `failed`. That covers the sweep's final refusal and Stripe answering "failed" for a refund cancelled here. A cancelled refund keeps its reason.
- `apps/web/src/lib/payments/stripe-events.ts`: new pure `refundNeedsLookup(createdAt, now)`, by age alone (over 23 hours, or an unreadable date).
- `apps/web/src/lib/payments/stripe.ts`: `sendRefund` uses it instead of `attempts > 0 && age > 23h` (MAK-019). "Try again" resets the attempts but no longer skips the lookup.
- **Not changed (owner decision D-6):** settling while a chargeback is open. No written rule covers it.

**Docs.** ADR-138 added. Two sentences in `docs/DATABASE_DESIGN.md` (refunds) updated: the first said refused refunds free their amount, the second now describes how staff refunds count.

**Verification.**

| Step | Result |
|---|---|
| Dry run in a rolled-back transaction, then `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| New pgTAP `77_refund_integrity` (17) | **17/17 pass** |
| The same tests before 0154 was applied | Fails with the audit's figures: $50.00 queued instead of $38.00, and $62.00 committed on a $50.00 payment. Stripe's success then fails with "Stripe refunded a different amount" / the refund-total check. |
| The same tests with only the old `refund_excess` and `record_refund_attempt` | 4 fail: $0 instead of $10.00 after a goodwill refund (MAK-018), and a cancelled refund turned `failed` in both paths. |
| Existing refund suites `20_online_payments`, `39_order_parts`, `57_counter_refunds`, `59`, `60` | Pass |
| Full `db:test` | 73 files, 2,735 tests; only the 3 environmental failures (role `kk`) |
| Vitest `stripe-events.test.ts` | 10/10. The 3 new tests: under 23 hours no lookup; over 23 hours a lookup with the attempts at 0; an unreadable date gets a lookup. |

**What could not be tested here.** A real Stripe refund, which needs Stripe test keys; see the readiness plan.

### MAK-005: Admin → Orders for a past day, and its export (migration 0155, ADR-139)

**What changed.**
- `supabase/migrations/0155_division_orders_window.sql` restates `api.division_orders`:
  - **`until`:** rows placed before it only, open rows included;
  - **`offset`;**
  - **`limit`** up to 1,000 (was 200);
  - **a total order** (status group, placed time, label, id), so pages neither overlap nor skip;
  - a window that ends before it starts is refused.

  Scope and rights are unchanged: `orders.view` at the outlet, and the online-payment rule.
- `apps/web/src/lib/admin/order-pages.ts` (new, pure): `readAllPages` reads until a short page. It keeps each row once by id, and reports `complete = false` only past the page limit.
- `apps/web/src/lib/admin/orders.ts`:
  - new `listOrderWindow(client, since, until?)` reads up to 20 pages of 1,000;
  - `listOrders` uses it, so the Dashboard's list is complete too.
- `apps/web/src/app/admin/(console)/orders/page.tsx` asks for the chosen day (start to end of day). Today still shows every older open order.
- `OrdersBoard.tsx` has a new optional `complete` prop. When false, a status line says the list is cut. The CSV export already used the board's rows, so it is now complete. The `.listCut` style is in `orders.module.css`.

**Docs.** ADR-139 added. The `api.division_orders` row in `docs/DATABASE_DESIGN.md` updated.

**Verification.**

| Step | Result |
|---|---|
| Dry run, `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| New pgTAP `78_division_orders_window` (8) | **8/8 pass:** a day with 252 parts after it returns its 5; pages of 100/100/57 hold all 257 once; an open part after the window is left out; a bad window is refused; unknown keys are still refused. |
| Same test against the old function | Fails: the old function has no `until`, so a past day cannot be asked for. Test 3 shows the original cut: 200 newer rows and none of the day's. |
| Real local data, as a temporary platform admin (rolled back) | Old call: **0** of 23 December's parts. New window: **316**, equal to a direct count of that day's visible parts. |
| Vitest `order-pages.test.ts` (4) | Pass: 316 rows over two pages; an exactly full last page; a row pushed onto the next page kept once; the cut flag. |
| `tsc --noEmit` (apps/web) | Pass |
| Dev server: `admin.localtest.me:3000/orders` signed out | 307 to sign-in: the page compiles. |

**Not run (needs your OK):** the `admin` Playwright project, which would open a past day in the browser and compare the export's row count. The brief's rules keep that project behind your approval.

### MAK-016, MAK-017: the supplier pay run (migration 0156, ADR-140)

**What changed.** `supabase/migrations/0156_pay_run_integrity.sql` restates `api.pay_suppliers` from its live definition (0147) with three changes:
- **"Listed twice"** is judged on `private.juuid(id)`, so one invoice in two letter cases counts once (MAK-016). An unreadable id was already refused by `juuid`.
- **What is left** on each invoice is read again from `private.delivery_paid` just before its part is inserted. Each delivery is locked by `delivery_for`.
- **Totals (MAK-017).** Only a **missing** total is filled in (`where total_cents is null`), each one audited as `inventory.delivery_checked` with `pay_run: true` and the batch, part or no part. A known total that differs is refused ("an invoice's total is changed in Check delivery"). This follows ADR-134 point 3. The pay-run screen sends known totals unchanged (`PayRunPanels.tsx:71`), so the screen is unaffected.

**Not changed.** `receive_delivery` and `save_purchase_order` still judge "listed twice" on raw strings. There it only allows a duplicate line on a direct API call, with no money effect, so it is left as a Low item.

**Docs.** ADR-140 added. One sentence in `docs/DATABASE_DESIGN.md` (deliveries).

**Verification.**

| Step | Result |
|---|---|
| Dry run, `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| `74_pay_run` (47) against the new function, before applying it | 47/47 |
| New pgTAP `79_pay_run_integrity` (10) | **10/10 pass** |
| The same test before 0156 | Fails: the lower/upper-case pair is accepted and paid twice ($100.00 on $50.00), so the following steps fail too; with the steps run alone, a known total is written down to $0 and no audit row exists for a total entered without a part. |

### MAK-011: cancelling after an item was taken out (migration 0157, ADR-141)

**What changed.** `supabase/migrations/0157_cancel_returns_what_was_there.sql`:
- New `private.return_sold_stock(group, note)`. For each line it gives back what the line sold less what was taken out of it (`order_item_removals`), once per line, over however many sale movements the line has.
- **The four cancel paths** (`private.transition_fulfillment`, `private.customer_cancel`, `api.pos_void_unpaid`, `private.cancel_unpaid_card_order`) call it in place of their identical loop. The migration was **generated from the live definitions**: a script replaced that one loop and checked that it matched exactly once in each function. The now-unused `v_mov` declaration was dropped. Nothing else in those functions changed.
- Uncollected parts (`expire_uncollected`) are not touched: that is owner decision D-2.

**Docs.** ADR-141 added. One sentence in `docs/DATABASE_DESIGN.md` (`order_item_removals`).

**Verification.**

| Step | Result |
|---|---|
| Dry run, `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| New pgTAP `80_cancel_returns` (7) | **7/7 pass:** staff cancel (3 sold, 2 out, 1 back), customer cancel (3 sold, 1 out, 2 back), unpaid card order (3 sold, 2 out, 1 back), nothing out (all back, one movement per line). |
| The same test before 0157 | 3 fail with the audit's figures: all 3 come back each time. |
| Full `db:test` after 0154–0157 | 76 files, 2,760 tests; only the 3 environmental failures. |
| `db:concurrency` | 8/8 |

**Not separately tested.** `api.pos_void_unpaid` was not run end to end here; it uses the same helper. Its existing till tests pass.

## 3. P1 fixes

### MAK-007, MAK-066, MAK-015: lines that cannot be ordered are named, in the cart and at checkout (FR-C-13)

No schema change and no change to what the database accepts: `api.quote_cart` and `api.place_order` already refused a switched-off option. Only the web app now agrees with them and says so.

**What changed.**
- **`apps/web/src/lib/cart/cart.ts` (MAK-007):**
  - `checkModifiers` refuses an option staff switched off and names it ("Macroni is sold out."). The cart's `add` therefore refuses it too (HTTP 422).
  - The new `lineProblem` says why a line cannot be ordered.
- **`apps/web/src/lib/cart/cart.ts` (MAK-066):** `viewCart` returns `unavailable`: each line it leaves out, with its name, pack, chosen options and the reason. `removed` stays, now equal to `unavailable.length`.
- **`CartButton.tsx` and `cart.module.css`:** the amber notice names each such line with its reason and gives it its own Remove button. Before, it said only "Some items can't be ordered right now", and the lines stayed in the cookie, where they counted against the 40-line limit.
- **`apps/web/src/lib/checkout/cart-change.ts` (new, pure):** `checkoutKey`, `droppedNames`, `lineLabel` and `listNames`.
- **`checkout.ts`:** `checkoutCart` also returns `leftOut`, the named lines. This is additive; the peer's edits in that file are untouched.
- **`CheckoutPage.tsx`:** takes its cart key from `checkoutKey` (same format as before) and passes the names. A cart where nothing can be ordered now says "Nothing in your cart can be ordered" and names the lines, not "Your cart is empty".
- **`actions.ts` and `CheckoutForm.tsx` (MAK-015):**
  - The form posts the cart key it showed. If the cart differs when Place Order arrives, nothing is placed: the action prices the cart as it is now and returns the new total with the names of the lines that dropped out.
  - The dialog is titled "Your order changed" and reads "Jollof Rice · Regular · Chicken · Macroni can't be ordered right now and was taken out of your order. Your total is now …".
  - Place Order posts the new cart key with the new total, so the dialog does not come back.
  - A page that posts no key keeps the old total-only check. The "left out" note at checkout names the lines.

**Docs.** `docs/UI_UX_DESIGN_SYSTEM.md`: the cart panel (§2.8) and the checkout errors line.

**Verification.**

| Step | Result |
|---|---|
| Vitest `cart.test.ts` (new, 6) and `cart-change.test.ts` (new, 7) | 13/13 pass. The switched-off option test fails on the old `checkModifiers`. |
| Typecheck (apps/web and root), eslint, stylelint, prettier on the changed files | Clean |
| Live dev server, through `/api/cart` | Option switched off: the line appears in `unavailable` with "Macroni is sold out."; adding it again returns 422; Remove clears it. The option was switched back on. |
| Browser, guest checkout (scratch script with screenshots) | Option switched off after the page loaded: the dialog names the line and the new total ($14.06, was $29.21). **Review Order** shows the note. The panel lists the line with Remove, and Remove works. **Place Order** places one order at $14.06 with only the remaining line, with no second dialog. That test order (MK-261226-5025) was cancelled at once through `private.customer_cancel`. |
| New e2e test in `kitchen-checkout.spec.ts` (`behaviour` project) | Passes. It switches Salad off after the page loads and checks: the dialog names the line, nothing was placed, the option cannot be added again, Review Order shows the note, and the cart names and removes the line. The option is switched back on in `finally`. |
| `kitchen-checkout.spec.ts` and `joint-checkout.spec.ts` in full | 12/12 pass, including the existing "Prices changed" test for a tampered total. |

### MAK-009: online scheduled pickup times are the ones offered (migration 0158, ADR-142)

**What changed.**
- **`supabase/migrations/0158_online_pickup_slots.sql`:** `private.resolve_cart` is restated from the live definition with one block added. An online scheduled time must be:
  - on the 15-minute grid;
  - no sooner than now + `prep_minutes_max` − 15 minutes.

  These are the times `api.pickup_times` offers, with one slot of allowance for the time on the page. Otherwise: `MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered`.
- **Not changed:**
  - till (pos and phone) orders;
  - the 14-day horizon (**owner decision D-8**, together with MAK-010);
  - whether the outlet must also be open at release time.
- **`apps/web/src/lib/checkout/actions.ts`:** on that refusal the action calls `refresh()` (Next 16, from Server Actions only). The page reads the pickup times again and shows "That pickup time has passed. Choose another." on the pickup field, keeping what was typed.
- **`supabase/tests/database/05_orders.test.sql`:** its online scheduled order used a whole minute three hours ahead, which the page could never send. It is moved to the hour. What the test checks (holding and release) is unchanged.

**Docs.**
- ADR-142.
- `docs/DATABASE_DESIGN.md` ("Open, cutoff and schedule").

**Verification.**

| Step | Result |
|---|---|
| Dry run, `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| New pgTAP `81_online_pickup_slots` (9) | **9/9.** Accepted: first slot, one slot earlier, 13 days ahead, a guest order at a slot, a till phone order between slots (as the seeded admin). Refused: the next quarter hour, a time between slots. |
| The same test before 0158 | The 2 refusals fail. |
| Full `db:test` | Only `05_orders` failed, on the off-grid fixture above; after the fixture change 05 passes (106/106). The 3 known environmental failures remain (local role `kk`: 06 #1, 55 #2, 58 #1). |
| New e2e test, `kitchen-checkout.spec.ts` | Passes: a time between slots is refused with the field message, no order is placed, and the typed details stay. |

### MAK-030: the menus say when online orders cannot be placed now (FR-C-04)

**What changed.**
- **`apps/web/src/lib/checkout/ordering-notice.ts` (new, pure):** the message from `api.pickup_times`. It covers four cases:
  - paused (the database refuses every online order while paused, for later too);
  - past the cutoff, naming the first time to order ahead for ("tomorrow at 10:00 AM", in the shop's time zone);
  - no times;
  - the division takes no online orders.

  Null while an order can be placed for as soon as possible.
- **`components/storefront/OrderingNotice.tsx` and `ordering-notice.module.css`:** one amber line under the header. `KitchenFrame` and `StoreFrame` render it, each for its own division. `checkout.ts` exports its existing `pickupTimes` reader.

**Docs.**
- `docs/UI_UX_DESIGN_SYSTEM.md` ("Ordering notice").
- ADR-142, "Menus" section.

**Verification.**

| Step | Result |
|---|---|
| Vitest `ordering-notice.test.ts` (6) | Pass |
| Live dev server (scratch script with screenshots at 1280px and 390px) | No notice while open. With the Kitchen paused: the Kitchen shows "Online ordering is paused right now. You can still order at the counter or call us." The Store shows nothing. The pause was cleared afterwards (`ordering_paused_until` back to null, as it was). |
| e2e | Not added. Pausing the Kitchen in a test would refuse the orders of the checkout tests that run beside it in the same project. |

### MAK-010: stock held by an unpaid order far ahead → owner decision D-8

Not changed. Taking stock at order time is a recorded design choice (ADR-052, §7.4). The horizon and a cap per item are set out as D-8 in `MAKOLA_OWNER_DECISIONS.md`, recommending option A (3 days) with option B (a cap per item).

### MAK-028: a staff password can be set through the action only when a reset asked for it

**What changed.**
- `apps/web/src/lib/auth/staff-actions.ts`: `changeStaffPassword` now refuses a session whose `must_change_password` is not set. Before, only the page redirected, and a Server Action is a public endpoint. Any staff session (a borrowed one, or one left at a till) could post a new password without knowing the current one.
- The forced change after a reset works as before. Staff have no other change-password screen, so nothing is lost.
- **Till lock:** a session that must change its password cannot use the till at all, so the "locked till" route the audit describes goes through this same check.
- **Not added:** a voluntary "change my password" screen that asks for the current password. That would be a new feature.

**Docs.** `docs/SECURITY_AND_PERMISSIONS.md` (staff accounts, first sign-in).

**Verification.**

| Step | Result |
|---|---|
| Vitest `staff-password.test.ts` (new, 2), with the action's dependencies mocked | Without the flag: refused, and `updateUser` is never called. With it: the password is set. The first test fails on the old code. |
| Typecheck | Clean |
| e2e | **Not run.** The forced change is covered by `admin-staff.spec.ts` in the `staff` project, which needs the owner's OK. |

### MAK-047: a malformed Finance code setting stops the server instead of turning the lock off

**What changed.**
- `packages/config/src/env.ts`: the server environment schema checks `MAKOLA_FINANCE_CODE_MINUTES`. Empty or a whole number is accepted; anything else (`15m`, `abc`, `-5`, `2.5`) fails `readServerEnv`. That runs at startup (`instrumentation-node.ts`) and in `next.config.ts`, so the server does not start.
- `apps/web/src/lib/admin/finance-lock.ts`: `financeCodeMinutes` throws for such a value instead of returning 0 (no lock), in case it is ever reached without the startup check.
- Unset, empty or 0 still means no lock, as ADR-121 says. The local `.env.local` value is a whole number and still works.

**Docs.**
- ADR-121 point 1 amended.
- `docs/DOMAIN_AND_ENVIRONMENT_SETUP.md` (the variable's row).

**Verification.**

| Step | Result |
|---|---|
| Vitest `config.test.ts` (new case) and `finance-lock.test.ts` (updated) | Pass. The old test asserted the fail-open behaviour ("15m" → 0) and was changed on purpose. |

### MAK-021: Admin's product list, product export and category counts read past 1,000 rows

**What changed.**
- `apps/web/src/lib/admin/catalogue.ts`: `listProducts` reads page by page in id order with the shared `readAllPages` helper (`order-pages.ts`, from MAK-005), then sorts by name as before. 1,000 rows a page is the configured `max_rows`, with a ceiling of 100 pages. Past that ceiling it throws rather than show a list that looks whole but is not. The product export uses `listProducts`, so it gets every product too, and so does its audit entry's count.
- `apps/web/src/lib/admin/categories.ts`: the category product counts read the assignments page by page in the same way.

**Verification.**

| Step | Result |
|---|---|
| Vitest `catalogue.test.ts` (new case) | A fake API that, like PostgREST, never returns more than 1,000 rows a request, holding 2,345 offerings. `listProducts` returns all 2,345, each once, sorted by name, in three requests. |
| Real API, query shapes | The new `order` + `range` queries on `division_offerings` and on `category_assignments` (with its embedded filter) answer 200. |
| Typecheck | Clean |
| e2e | `admin-products.spec.ts` is in the `admin` project. Not run (needs the owner's OK). |

### MAK-024: unexpected failures leave a trace

**What changed.**
- **`apps/web/src/lib/observability/report.ts` (new):** `reportUnexpected(scope, message)` writes one server log line with where the failure happened and the error's message, email addresses removed, cut at 300 characters. When Sentry is on, it also sends an event; events pass through the existing scrubber. It never throws.
- **23 action modules:** the `default` branch of each module's error-to-message function (the one that says "Something went wrong") now calls it first. It is one added line per module plus the import, generated by a script that touched only a `default:` followed by that message. The customer or staff member sees the same message as before. The modules are:
  - `admin/`: asset, catalogue, category, customer, delivery, device (×2), finance, location details, option, order, outlet settings, product import, promotion, purchase order, staff, stock, supplier, tax and transfer actions;
  - `adverts/advert-actions`, `kds/actions`, `pos/actions`.
- **`components/not-found/ErrorScreen.tsx`:** a page that fails in the browser (no server digest) is sent to Sentry once, when Sentry is on. A failure with a digest was already reported by the server (`onRequestError`).
- **Not done:** making a Sentry DSN required in production. That needs the owner's Sentry account, so it is a staging-readiness item in the final report.

**Docs.** `docs/ARCHITECTURE.md` (observability line).

**Verification.**

| Step | Result |
|---|---|
| Vitest `report.test.ts` (new, 2) | One log line with the scope and the email removed. Never throws on undefined or very long input. |
| Typecheck, eslint, prettier on `apps/web/src/lib` and the error screen | Clean |

### MAK-025: the order-email function is pinned, type-checked and tested

**What changed.**
- **`supabase/functions/notify-outbox/index.ts`:**
  - `npm:nodemailer@6.9.16` is now `npm:nodemailer@11.4.0`. `npm audit` lists 22 advisories against 6.9.16 (one rated high overall); all are fixed by 10.1.4. Examples:
    - GHSA-mm7p-fcc7-pg87 (email to an unintended domain);
    - GHSA-c7w3-x93f-qmm8 (SMTP command injection);
    - GHSA-rcmh-qjqh-p98v (address parser DoS).
  - `jsr:@supabase/supabase-js@2` (floating) is now the exact `2.120.1`, the version in `pnpm-lock.yaml`, which is published on JSR.
- **`supabase/functions/notify-outbox/render.test.ts` (new, 6):**
  - the confirmation (ASAP and scheduled, in the shop's time zone), ready, and the kitchen alert;
  - lines taken out are left off;
  - the link, and no link without a site address;
  - HTML escaping of a customer's name;
  - unknown kinds give no email.
- **`supabase/functions/tsconfig.json` (new):** type-checks `render.ts` and its test. The root `typecheck` script runs it, and Vitest's include list has `supabase/functions/**/*.test.ts`, so CI's `pnpm check` covers both.
- **Not done:**
  - a `deno.json` with a lock file (needs Deno, which is not installed here);
  - a CI job that serves the function against Mailpit (needs the edge runtime in CI, which CI starts without).

  Both are staging-readiness items in the final report.

**Docs.** `docs/DECISIONS.md` (ADR-053's function line).

**Verification.**

| Step | Result |
|---|---|
| `npm audit` of nodemailer 6.9.16 (scratch folder) | High, 22 advisories, all ≤ 10.1.3. Latest is 11.4.0 (needs Node ≥ 20; Supabase's Deno runtime provides Node compatibility). |
| nodemailer 6.9.16 and 11.4.0, side by side, against a minimal SMTP server (scratch script) | With the function's own transport options, each version **verifies**, authenticates with the same user and password, and delivers one message with the same sender, recipient, subject, and text and HTML parts. |
| Vitest `render.test.ts` | 6/6 |
| `tsc -p supabase/functions/tsconfig.json`, eslint | Clean |
| The function on the edge runtime | **Not run.** There is no edge runtime locally (the stack runs without it). The Deploy workflow's SMTP `verify` call after deployment is the first real check: see the readiness plan. |

### MAK-046: error reports mask phone numbers, and the privacy note says what is removed

**What changed.**
- **`apps/web/src/lib/observability/sentry-options.ts`:** `scrubText` also masks phone numbers. A phone number is a run of digits with phone punctuation that:
  - holds 10 to 15 digits;
  - is not a date or time;
  - does not continue an identifier (so order numbers such as MK-261226-5025 stay readable).

  Every Sentry event message, exception value and breadcrumb already passes through `scrubText`, and so does the new `reportUnexpected` log line (MAK-024).
- **`docs/LAUNCH_READINESS.md`:** the privacy notes said names, emails, phones and addresses were removed. They now list what is removed and masked, and say that a name or street address can still appear in an error message.
- **The customer-facing privacy notice (`content/legal.ts`):** already accurate ("cookies, form contents, email addresses and other details of your request"). Not changed.

**Verification.**

| Step | Result |
|---|---|
| Vitest `sentry-options.test.ts` (3 new cases) | Phone numbers masked in a Postgres key message, in US and international formats. Dates, times, amounts, order numbers and part labels kept. Emails masked as before. 10/10 in the folder. |
| Typecheck | Clean |

### MAK-041, MAK-042: the health check sees a stalled payments job; the restore runbook is corrected (migration 0159, ADR-143)

**What changed.**
- **`supabase/migrations/0159_health_sees_payments.sql`:** `api.health` is restated from the live definition with one condition added. It reports `jobs: late` when `private.payment_work_late()` is true: payment work due more than five minutes ago, which is what happens when the sweep has no Vault secrets and returns quietly. The keys are unchanged, and with card payment off nothing changes.
- **`docs/LAUNCH_READINESS.md` §3:**
  - `Deploy` writes only the email job's Vault secrets; the payment ones are re-created by hand.
  - Storage files (photos, asset files, invoices, uploads) are **not** in database backups. They are backed up separately, with a CLI example per bucket.
  - Moving to a restored project needs `PRODUCTION_PROJECT_REF` and `SUPABASE_PROJECT_REF` changed and a redeploy.
  - The drill copies one bucket.
- **Not done:** having `Deploy` write the payment secrets. It does not hold the payments secret today, and changing the Deploy workflow is the owner's to approve. The readiness plan lists it.

**Docs.**
- ADR-143.
- `docs/DATABASE_DESIGN.md` (the 0130 paragraph).

**Verification.**

| Step | Result |
|---|---|
| Dry run, `migration up`, `db:types`, `db:snapshot`, `db:lint` | Clean |
| New pgTAP `82_health_sees_payments` (6) | 6/6: no work, not late; a refund due 2 minutes, not late; due 10 minutes, late; health `late`; health uses the condition; keys unchanged. |
| The same test before 0159 | The health and definition checks fail. |
| `25_launch_readiness` (checks the health keys) | Passes |
| **Note on the local stack** | The local health check says `late` anyway: 224 queued emails are overdue because no email function runs locally. The test clears them inside its transaction. |

### MAK-022: migrations must keep the previous release working, and CI checks it (ADR-144)

**What changed.**
- **`scripts/check-migration-compat.mjs` (new; `pnpm check:migrations`, added to `pnpm check` and so to CI):** a migration numbered 0160 or later may not do any of the following without a `-- compat: <reason>` line:
  - drop or rename an `api` function;
  - drop a `public` table or view;
  - drop or rename a `public` column or table.

  Commented-out SQL is ignored.
- **`docs/LAUNCH_READINESS.md` §4:** the rule (expand, migrate, contract), and why app rollback depends on it.
- **0151 (the peer's migration, already applied locally):** not changed. It replaces two `api` functions, but no hosted project exists, so no running app calls the old ones. Every migration up to 0159 ships in the first release.
- **Not done:** reordering the Deploy workflow (build before `db push`), and running the previous release's e2e suite against the new schema. Both are in the readiness plan for the owner.

**Docs.** ADR-144.

**Verification.**

| Step | Result |
|---|---|
| Sample migrations in a scratch folder | Refused: an `api` function drop, a column rename, a column drop. Passed: a commented-out drop, a drop with `-- compat:`, a pre-0160 drop. |
| The repository's migrations | `check:migrations: ok` |

### MAK-023: the seven e2e projects missing from CI are added

**What changed.**
- **`.github/workflows/ci.yml`:** `ask`, `assets`, `dashboard`, `finance`, `pay-run`, `products-bulk` and `room-checks` are added to the end-to-end step, and the header says so.
- **What CI still leaves out**, now all named in the header with the reason:
  - `visual`: baselines captured on Windows;
  - `payments`: needs Stripe test keys;
  - the installed-browser cookie checks (`auth-cookies-chrome`, `-edge`, `-firefox`);
  - the hero video in other browsers.

**Verification.** Run with the owner's OK on 2026-12-26 (§6). All seven pass: `ask` 1, `assets` 13, `dashboard` 6, `finance` 15, `pay-run` 4, `products-bulk` 1, `room-checks` 4.

### Follow-up: the Kitchen site showed "Something went wrong" (reported by the owner, 2026-12-26)

**Cause.** The cart button from MAK-066 read `cart.unavailable.length`. The shared dev server on :3000 had recompiled the button, but its server still answered `/api/cart` from an older in-memory copy of `viewCart`, without `unavailable`. Every page with the cart button therefore crashed. The source and the compiled file on disk were both correct: the server never reloaded the module. A probe in the route confirmed this: the route itself reloaded, but `viewCart` stayed at the old version.

**The same mismatch can happen in production** for a few minutes during a release, when a page loaded from the new release asks a server still on the old one.

**What changed.** `CartButton.tsx` reads `cart?.unavailable ?? []`, so a reply without the field shows no notice instead of crashing.

**Verification.**

| Step | Result |
|---|---|
| Kitchen on the shared dev server (:3000), in Chromium | Menu shown, no page error (before: "Something went wrong", `TypeError: Cannot read properties of undefined (reading length)` in `CartButton`) |
| A fresh production build of the same code on :3100 | `/api/cart` returns `unavailable: []`; Kitchen loads with no console error |
| `tsc`, ESLint, Prettier on the file | Pass |

**For the owner:** restart the dev server on :3000 when convenient, so it serves the current `viewCart`. Until then, that server will not name unavailable cart lines.

---

## 4. Final verification run (2026-12-26, after every change above)

Run on the local stack, with the working tree as it stands, nothing committed.

| Check | Command | Result |
|---|---|---|
| Database rules | `pnpm db:test` | 78 files, 2,775 tests. **3 fail, all environmental (MAK-082):** `06` #1, `55` #2 and `58` #1 list every role holding a permission, and a custom role `kk` was created in the local database on 26 December. They fail the same way without this remediation's changes. Every new file (76 to 82) passes. |
| Database lint | `pnpm db:lint` | No findings |
| Parallel orders | `pnpm db:concurrency` | 8 of 8 pass: identical submissions give one order, numbers are distinct and consecutive, and the last unit is sold exactly once |
| Unit tests | `pnpm test` | 77 files, 1,045 tests pass (1,030 before the P1 work) |
| Types | `pnpm typecheck` | Pass, including the order-email function (`supabase/functions/tsconfig.json`) |
| Formatting | `pnpm format:check` | Pass |
| Lint | `eslint .` and `stylelint "**/*.css"`, ignoring `apps/web/dist` and `apps/web/out` | Pass. `apps/web/dist` is an ignored build output left by another session (`MAKOLA_DIST_DIR`). Linted as it is, it reports about 1,900 problems. It is not in git, so CI never sees it. |
| Migration compatibility | `pnpm check:migrations` | ok |
| Secrets | `pnpm check:secrets` (on a copy of the index with every working file added) | ok |
| Independence from the reference projects | `pnpm check:independence` (same index) | ok |
| Production build | `pnpm build` with `MAKOLA_DIST_DIR=out` (ignored), so the running dev server's `.next` was not touched | Pass, no errors or warnings |

**Not run:**
- **End-to-end tests:** not part of this run. They were run afterwards, with the owner's OK (§6).
- **CI itself.** It runs on a push, and pushing is the owner's.
- `pnpm load:rate-limits` and `pnpm audit --prod`. Nothing in this remediation touches the rate limits or the dependencies.

---

## 5. Not done in this remediation

**Waiting for an owner decision** ([`MAKOLA_OWNER_DECISIONS.md`](MAKOLA_OWNER_DECISIONS.md)): MAK-008 (D-1), MAK-012 (D-2), MAK-013 (D-3), MAK-020 (D-4), MAK-001 follow-up (D-5), MAK-006 follow-up (D-6), MAK-070 (D-7), MAK-009 follow-up and MAK-010 (D-8), MAK-032, MAK-072 and MAK-051 (D-9), MAK-076 (D-10).

**Needs the owner's accounts (MAK-004):** the hosted environments, the staging release, and the restore and rollback drills. The plan is in [`MAKOLA_FINAL_VERIFICATION_REPORT.md`](MAKOLA_FINAL_VERIFICATION_REPORT.md).

**P2 and P3, not started.** They are listed in the audit's section 14:
- **Money and reports:** MAK-033 to MAK-037, MAK-054, MAK-055.
- **Customer-facing:** MAK-029, MAK-031, MAK-050, MAK-062 to MAK-065, MAK-067.
- **Performance:** MAK-038, MAK-039, MAK-043 to MAK-045.
- **Database:** MAK-048, MAK-049, MAK-056, MAK-057, MAK-068.
- **Devices:** MAK-051, MAK-058, MAK-069.
- **Shop server, before one is used:** MAK-026, MAK-027, MAK-052, MAK-059.
- **P3:** MAK-040, MAK-053, MAK-060, MAK-061, MAK-071, MAK-073 to MAK-075, MAK-077, MAK-079 to MAK-081.

**Open from this work:** nothing. MAK-023 was verified in §6.

---

## 6. End-to-end run, with the owner's OK (2026-12-26)

### How it was run

- **The shared dev server on :3000 was not used for the result.** It was still serving an older in-memory copy of part of the server code (see "Follow-up: the Kitchen site" in §3), so a run against it would not test the current code.
- Instead, a production build of the working tree was made into the ignored folder `apps/web/out`, for the local root `localtest.me:3100`, and started with `next start --port 3100`. This is how CI runs the tests.
- **Command:** CI's own list of projects (`.github/workflows/ci.yml`), with `--workers=1` and `MAKOLA_E2E_ROOT=localtest.me:3100`.

**Correction to earlier entries.** The `behaviour` runs reported under MAK-007 and MAK-009 ran against the :3000 server, which was stale on the server side. They have been repeated on the fresh build. The new tests pass there:
- *an option switched off after checkout opens* (MAK-007, MAK-015, MAK-066);
- *a pickup time the kitchen does not offer is refused* (MAK-009).

### Results

| Run | Result |
|---|---|
| 1. CI's list | 235 passed, 3 failed, 107 did not run. The tests that did not run depend on the `auth` project, which had failed. |
| 2. CI's list, with `--no-deps` | 320 passed, 6 failed, 19 did not run (serial files stop at their first failure) |
| `staff` alone, after the fix below, run twice | 22 of 22 |
| `behaviour` `joint-checkout` alone, after the fix below, run three times | 15 of 15 |
| The reset-email test, against :3000 | Passes |

### Three test fixes

Each failure was a test problem, not a product fault. No product code or permission changed to make a test pass.

1. **`joint-checkout.spec.ts`: wait for the cart panel to close.**
   - The panel slides away for 180 ms before it closes, and until then the page behind it is inert.
   - On a production build the page has already re-priced by the time "Close cart" is clicked, so the test typed into the inert form at once. The typing was silently dropped, and the order was refused for missing details.
   - "First name" only looked kept because it already held the same text. On the slower dev server the timing hid the problem.
   - The test now waits for the panel to be hidden, as the Store steps in the same file already did.
2. **`auth-cookies.spec.ts`: look for the email address in the page itself.**
   - The Store header's account panel now shows the address too, so `getByText(email)` matched two elements.
   - Narrowed to the main region, as `kitchen-register.spec.ts` already does.
3. **`admin-staff.spec.ts`: wait for a role's save to finish before leaving the page.**
   - "Save" is disabled while it saves as well as after. The test's `toBeDisabled()` passed at once, and the next navigation could cancel the save.
   - Confirmed with a temporary pause, which made the test pass.
   - The test now waits for the save's server response.

### Failures that are environmental (not changed)

| Test | Why |
|---|---|
| `auth` › a reset email links back to the site that sent it | Local Auth accepts redirects only to the :3000 hosts (`supabase/config.jsonc`). It passes against :3000. The allow-list was not widened. |
| `kds` › two screens on one order / a mixed order; `store-display` › a mixed order | `MAKOLA_RATE_LIMITED`: these specs order with one fixed contact, and the limit is per contact per hour (0051). Two full runs within an hour reach it. They passed in run 1, and CI starts from a fresh database. |
| `devices` › tills and displays in one list | Expects no shop server. The local database has one in "provisioning" for Houston, created at 11:45 by a temporary admin account of another test run. |
| `admin` › Export gives only the picked products | The spec was changed at 12:29 by another session working in this repository at the same time, together with `ProductsTable.tsx` and `Picks.tsx` (12:31). The build under test (11:57) predates that work. |

### Local environment findings

- **Another session is working in this repository at the same time.** It changed e2e specs and Admin product files during these runs, and its test runs share the local database. Its in-progress work was not touched.
- **The local email function is down.** `supabase_edge_runtime_makola-rev` exited 36 hours ago, so order emails fail with "name resolution failed". 227 are queued, and `/api/health` reports `jobs: late` correctly (ADR-143). The container was not restarted: restarting it would send every queued email at once.
- **A leftover shop-server site** (`houston-bellfort`, provisioning) is in the local database. It was not deleted.

---

## 7. Owner request: Reports locks with Finance (2026-12-26)

**Reported.** "When the finance module is locked, its reports remain unlocked."

**Cause.** ADR-121 point 5 left Reports out of the Finance code on purpose: it is a managers' page (`reports.view`), not the admin's. The owner has now asked for it to lock too. That amends an accepted decision at the owner's request, so it is not a silent rule change.

**What changed.**
- **`app/admin/(console)/reports/page.tsx`.** For anyone holding `reports.view`, the page checks `financeLock` before reading any figure. While a code is due, it shows the Finance code card instead.
  - Staff without `reports.view` still see "Reports are for managers". A first version checked the lock first and asked them for a code they could never use. The `reports` e2e test "Kitchen staff cannot see reports" caught it.
- **`lib/admin/reports-actions.ts` (new): `unlockReports`.** Managers cannot call `unlockFinance`, which needs `admin.platform`. `unlockReports` needs only an Admin workspace, and checks the code on the caller's own session.
- **`lib/admin/finance-lock-server.ts`: `verifyAuthenticatorCode`**, now shared by both actions. Finance's code check moved here unchanged. A good code stamps the session's `amr`: it opens nothing the session could not already open, and one code opens Finance and Reports for the window.
- **`FinanceCodeGate`** takes `opens="reports"`: "Reports open for N minutes.", **Open Reports**.

**Not changed.**
- **The Dashboard's sales panel** reads the same figures as Reports, and still shows them while Finance is locked. It was left for the owner to decide.
- **The database** does not enforce the window. R-129 applies to Reports as it does to Finance.

**Docs.**
- ADR-121 points 5 and Tests, amended.
- `SECURITY_AND_PERMISSIONS` Finance row.
- `DOMAIN_AND_ENVIRONMENT_SETUP` variable row.
- `UI_UX_DESIGN_SYSTEM` code card.

**Verification.**

| Step | Result |
|---|---|
| Vitest `reports-lock.test.ts` (5) | Pass. With the lock check taken out of the page, the "locked" case fails. |
| Browser, fresh dev server, local 1-minute window, as the Kitchen manager | Open after sign-in; locked after 65 s with no figures shown; `000000` refused; a good code opens Reports; Finance stays closed to the manager |
| e2e `reports` (10) | Pass |
| e2e `finance`, `dashboard` (21), which use Finance's own code and refund codes through the shared helper | Pass |
| Full `pnpm test` | 78 files, 1,050 tests pass |
| `tsc` (apps/web), ESLint, Prettier on the changed files | Pass |

## 8. The owner's four decisions, built (2026-12-26)

The owner decided D-1 to D-10 in [`MAKOLA_OWNER_DECISIONS.md`](MAKOLA_OWNER_DECISIONS.md). Four need code; all four are in migration `0160_owner_decisions.sql` and ADR-145. Each function is restated from its live definition with only the new lines; no signature changes.

| Decision | Database (0160) | App |
|---|---|---|
| **D-5 (C):** only the platform admin registers a shop server | `api.create_site` refuses anyone without platform-wide `staff.manage`: "only the admin sets up a shop server" | Devices: a manager sees "The admin sets it up" in place of **Set up**; the panel says "Only the admin sets up a shop server."; the action shows the same sentence if refused |
| **D-6 (B):** no counter settlement during a chargeback | `api.settle_refund` refuses while the payment has an open dispute: "this payment has an open chargeback; wait for it to close" | Finance shows the database's sentence (no change needed) |
| **D-8 (A):** online orders at most 3 days ahead | `private.resolve_cart` refuses an online time after now + 3 days, with the same "no longer offered" refusal as MAK-009. Till orders keep 14 days | Checkout's message is now "That pickup time is no longer offered. Choose another." (it was "…has passed…", which no longer fits a time too far ahead). §3's MAK-009 entry above quotes the old sentence as it was then |
| **D-9 I-2 (B):** customer search only, below manager | `api.staff_customers` without `customers.manage`: nothing under 3 characters (like wildcards not counted), then the first 50 matches, no paging; `search_only` and `narrow` | Admin → Customers: "Type at least 3 letters of a name, email or phone"; "More match: type more to narrow the search" beside the count |

**Tests changed.**
- pgTAP `81_online_pickup_slots` asserted that an online order 13 days ahead is accepted; it now checks 2 days accepted, beyond 3 days refused, and the till at 13 days.
- pgTAP `73_sync_engine` and `76_sync_security` registered sites as the location manager; they now use a platform admin, and 73 checks the manager is refused.
- e2e `admin-devices` expects no **Set up** for the Kitchen manager; `kitchen-checkout` the new message; `admin-customers` the Kitchen staff search.

**Verification.**

| Step | Result |
|---|---|
| Migration dry-run (rolled back), `migration up`, `db:types` (unchanged), `db:snapshot`, `db:lint`, `check:migrations` | Pass |
| pgTAP `83_owner_decisions` (17, new), `81` (11), `18`, `23`, `57`, `77` | Pass |
| Full `db:test` | Only environmental failures. The three known custom-role `kk` failures (06 #1, 55 #2, 58 #1). And 22, 73 and 76, which stop on a leftover local site row (`houston-bellfort`, provisioning, created at 11:45 by an earlier run): run with that row hidden inside their own rolled-back transaction, all three pass. The owner then had the row deleted (with its 6,478 queued copy rows and its revoked server device); 22, 73, 76 and 83 then pass as they are |
| Vitest `customers.test.ts` (7); full `pnpm test` | 78 files, 1,051 tests pass |
| e2e on a fresh dev server (:3101): `customers` | 8/8 pass, including Kitchen staff: prompt, no table, then the search finds the customer. A first run failed in the manager's email search: the email's digits (247) matched a phone of another spec's leftover customer. That search is unchanged for managers; the rerun passed |
| e2e `kitchen-checkout` | 8/8 pass |
| e2e `devices` | 3/3 pass, once the leftover site row was deleted (before that, the location showed "Setting up", not "Not set up") |
| Root `typecheck`, ESLint, `format:check` | Pass |
