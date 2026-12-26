# Makola: final verification report and production readiness plan

Written for: the owner, and whoever runs the staging and production releases with the owner's access.

**Date:** 2026-12-26
**Branch:** `predeploy-hardening` at `2d41734`, with every change below uncommitted in the working tree.
**Related documents:**
- [`MAKOLA_FULL_PROJECT_AUDIT.md`](MAKOLA_FULL_PROJECT_AUDIT.md): the original audit, unchanged.
- [`MAKOLA_FIX_LOG.md`](MAKOLA_FIX_LOG.md): every change, and how each was verified.
- [`MAKOLA_OWNER_DECISIONS.md`](MAKOLA_OWNER_DECISIONS.md): decisions only you can make.

Nothing was committed, pushed or deployed. No production deployment happens without your explicit approval.

---

## 1. Where things stand

**Verdict: ready for a staging release; not yet ready for production.**

The audit found two critical security holes, a red pipeline and a set of money, stock and checkout defects. All of those that are code problems are now fixed and covered by tests.

What remains is mostly outside the code:
- **Hosted environments.** They do not exist yet, so the release, restore and rollback have never run (MAK-004).
- **Ten business decisions** (D-1 to D-10).
- **Legal text.** The Privacy and Terms drafts need your approval and a lawyer's review.
- **End-to-end tests that sign in as staff.** These have not been run in this remediation.

---

## 2. What was fixed

| Audit | Problem | Fix | Proof |
|---|---|---|---|
| **MAK-001** (critical) | A location manager could download every staff password hash and two-step secret | Migration 0153: a shop server receives only active staff of its own location, never platform admins; tokens are blanked; only verified authenticators are sent | pgTAP 76 |
| **MAK-002** (critical) | A shop server could overwrite cloud rows, take over customer accounts, erase audit history and send emails | 0153: each uploaded change is checked against the stored row, the location, the table's own write rules and the email rules; a refusal is kept, never dropped | pgTAP 76 |
| MAK-014 | A re-sent stock movement could be counted twice | 0153: a duplicate insert is answered "duplicate" and not applied | pgTAP 76 |
| **MAK-003** | CI was red | The secrets check and the parallel-order test are fixed without loosening any permission; a last-unit contention test was added | Every check passes locally (§3); CI runs on your next push |
| MAK-005 | Admin → Orders lost past days, and lost orders after 200 parts; the export was incomplete | 0155: a date window and paging; the page says when a list is cut | pgTAP 78, unit tests |
| MAK-006, 018, 019 | A refund could be paid twice, an automatic refund could be swallowed, and "Try again" turned off the duplicate check | 0154: a refund ledger that counts committed refunds and refuses any excess | pgTAP 77, unit tests |
| MAK-016, 017 | The pay run could pay an invoice twice, and changed totals without an audit entry | 0156 | pgTAP 79 |
| MAK-011 | Cancelling after an item was taken out put missing units back into stock | 0157: only what was really there is returned | pgTAP 80 |
| MAK-007, 015, 066 | One switched-off option blocked checkout without saying why; dropped lines were hidden behind "Prices changed" | The cart and checkout name each line that cannot be ordered and let the customer remove it; the dialog says "Your order changed" | Unit tests, e2e `kitchen-checkout` |
| MAK-009 | A scheduled pickup time was not checked against the slots offered | 0158: online times must be on the 15-minute grid and allow for prep time | pgTAP 81, e2e |
| MAK-030 | The menus never said ordering was paused or had no slots | A notice under the header on the Kitchen and Store menus | Unit tests |
| MAK-028 | A staff password could be changed through the action without a reset request | Refused unless a reset asked for it | Unit tests |
| MAK-047 | A malformed Finance code setting turned the lock off | The setting is validated; a bad value stops the server | Unit tests |
| MAK-021 | Admin lists and exports stopped at 1,000 rows | Paged reads that fail loudly if incomplete | Unit tests |
| MAK-024 | Unexpected server errors left no trace | Every unexpected error is logged (scrubbed) and sent to Sentry when it is set up | Unit tests |
| MAK-025 | The order-email function was outside every check | Dependencies pinned; type-checked and unit-tested in `pnpm check` | Unit tests, typecheck |
| MAK-046 | The privacy notes overstated what error reports remove | Phone numbers are now masked too; the wording matches | Unit tests |
| MAK-041, 042 | The health check missed a stalled payments job; the restore runbook missed photos and payment secrets | 0159; runbook corrected | pgTAP 82 |
| MAK-022 | A release could apply a migration that breaks the running app | `pnpm check:migrations` refuses drops and renames from 0160 on, unless marked | Sample cases, check in CI |
| MAK-023 | Seven e2e projects never ran in CI | Added to CI | All seven pass locally (fix log §6) |

New architecture decisions: ADR-137 to ADR-144 in `docs/DECISIONS.md`.

---

## 3. Verification results

These are the results of the final run, after every change. Details are in the fix log, §4.

| Check | Result |
|---|---|
| `pnpm db:test` (database rules) | 2,775 tests in 78 files. **3 fail, for an environmental reason (MAK-082):** a custom role `kk` in your local database. A fresh database, as in CI, does not have it. All new tests pass. |
| `pnpm db:lint` | No findings |
| `pnpm db:concurrency` | 8 of 8 pass, including "8 buyers for the last unit: exactly one order" |
| `pnpm test` (unit) | 1,045 tests pass |
| `pnpm typecheck` | Pass |
| `pnpm format:check`, ESLint, Stylelint | Pass. Lint skips an ignored build folder, `apps/web/dist`, that another session left. |
| `check:migrations`, `check:secrets`, `check:independence` | ok |
| `pnpm build` (production build) | Pass |
| End-to-end, CI's full list, on a fresh production build (fix log §6) | 320 passed. 6 failed, all explained: 3 test faults, now fixed and rerun green, and 3 caused by the local environment (a port-bound auth redirect, an hourly order limit reached by repeated runs, a leftover shop server). 1 more fails because another session's in-progress work postdates the build. |

**Not verified:**
- **CI on GitHub.** It runs when you push.
- Anything on a hosted environment.

---

## 4. Readiness plan

Most of the mechanics are already written down. This plan puts them in order and adds what the remediation found. The step-by-step guide stays in [`docs/DOMAIN_AND_ENVIRONMENT_SETUP.md` §7](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md). The gates are in [`docs/LAUNCH_READINESS.md` §1](docs/LAUNCH_READINESS.md).

### 4.1 Before anything is pushed

1. **Run the end-to-end suite once more, after the other session's work is finished.** The run in fix log §6 is green apart from local-environment causes. The other session was still changing specs and Admin files during it, so run CI's list again on the final working tree.
2. **Review and commit the working tree.** It holds this remediation and the earlier rewards and adverts work (migrations 0151 and 0152).
3. **Push `predeploy-hardening`, and let CI go green.** Then merge to `main`.

### 4.2 Environments and secrets

- **Two Supabase projects (staging and production) and one Vercel project with a `staging` environment.** DOMAIN §7.3 to §7.8 covers setup. The project refs go in `scripts/deploy-target.mjs`, not in GitHub settings.
- **GitHub secrets and variables:** the list is at the top of `.github/workflows/deploy.yml` and in DOMAIN §7. The workflow refuses to run if one is missing.
- **Vercel environment variables**, per environment (DOMAIN §4):
  - `SUPABASE_SECRET_KEY` is server-only. No secret goes in a `NEXT_PUBLIC_` variable.
  - Staging uses Stripe **test** keys. Production uses live keys only when card payment is switched on, with `MAKOLA_PAYMENTS_LIVE=true`.
  - `MAKOLA_FINANCE_CODE_MINUTES` must be a whole number; a bad value now stops the server (MAK-047).
- **Recommended change:** treat `NEXT_PUBLIC_SENTRY_DSN` as **required in production**. It is documented as optional, but MAK-024's error reporting only alerts anyone when it is set.
- **Preview deployments** (`*.vercel.app`) must never point at the production database (MAK-075).
- **Rotate** any key that was ever pasted into a chat, an issue or a local file outside `.env.local`.

### 4.3 Migration strategy

- **Order:** the Deploy workflow applies migrations first, then the email function and auth settings, then builds and deploys the app. The schema is always one step ahead of the running app.
- **Rule (ADR-144):** from 0160 on, a migration may not drop or rename anything the previous release uses. Changes follow expand, migrate, then contract in a later release. `pnpm check:migrations` enforces this in CI.
- **The first release ships 0001 to 0159 together.** No hosted app exists yet, so nothing older needs to keep working.
- **Recommended improvements to the workflow.** Neither is done, because the workflow is release machinery you should approve:
  1. **Build the app before `db push`.** A build failure would then stop the release before the schema changes.
  2. **After a schema change, run the previous release's smoke test against staging.**
- **Staging first, always.** Production only by the manual start, on `main`, after CI passed for that exact commit (already how the workflow works).

### 4.4 Backups, and a restore rehearsal (G-3)

- **Database:** Supabase daily backups on the paid plan. Point-in-time recovery is optional and recommended once real orders flow.
- **Not in database backups** (LAUNCH_READINESS §3, corrected under MAK-042):
  - **Storage files:** the buckets `product-images`, `asset-files`, `stock-invoices` and `private-uploads`. Copy them on a schedule, at least weekly and before every release, with:
    ```
    supabase storage cp -r ss:///<bucket> <folder> --remote=<ref> --experimental
    ```
  - **Vault secrets for the payments job:** `payments_sweep_url` and `payments_sweep_secret`. Deploy writes only the email job's secrets. Re-create the payment ones by hand after a restore (DOMAIN §7.13). Since 0159 the health check reports `late` if they are missing while card work waits.
- **The rehearsal, on staging, within 14 days of launch:**
  1. Place test orders.
  2. Restore a backup to a new project.
  3. Copy Storage back and re-create the Vault secrets.
  4. Point staging at the restored project.
  5. Check that orders, photos, emails and `api.health` all work.
  6. Write down how long it took.

### 4.5 Rollback, and a rollback rehearsal (G-8)

- **App:** promote the previous Vercel deployment (LAUNCH_READINESS §4). This works only because migrations stay backward compatible (§4.3).
- **Database:** never roll back by restoring over live orders. Fix forward with a new migration. Restore only for data loss, as in §4.4.
- **Rehearse once on staging:**
  1. Deploy a release.
  2. Roll the app back to the previous deployment.
  3. Check that the old app works on the new schema.
  4. Roll forward again.

### 4.6 Monitoring, and responding to incidents

- **Uptime:** the `uptime.yml` workflow and an external monitor on `/api/health` (LAUNCH_READINESS §2). The health check now covers the email and payment jobs.
- **Errors:** Sentry, with scrubbed reports. Set alerts for new issues and error spikes, and send them to a phone, not only email.
- **Daily check, first two weeks:**
  - Admin's job warnings;
  - `sync.failures`, once a shop server exists;
  - the Unpaid list;
  - the refund attempts in Finance.
- **Incident response:**
  1. Check `/api/health` and Sentry.
  2. If ordering is unsafe, pause online ordering in Admin → Location → Ordering. The menus now tell customers (MAK-030).
  3. If the platform is down, use the manual fallback (LAUNCH_READINESS §6, ADR-039). Do not promise offline ordering.
  4. Roll back the app if the release caused it (§4.5).
  5. Write a short note: what happened, when, and what changes.

  Keep a named person on call for launch week.

### 4.7 Payment verification

Card payment is switched off for launch. Before switching it on:
1. Make decision **D-6** (a refused refund while a chargeback is open).
2. On staging with Stripe **test** keys, set up the webhook and the payments sweep as in DOMAIN §7.13, then run the `payments` e2e project (`checkout-payments`). Check each of these:
   - a paid order;
   - an abandoned payment, which must expire and cancel;
   - a full refund;
   - a part refund;
   - a refund that fails and is retried, which must never be paid twice (MAK-006);
   - a late payment after cancel, which must be refunded automatically.
3. Check that Admin → Settings → Online payments names the right Stripe account and lists nothing missing.
4. Only then, with live keys, place one real small order and refund it.

An order is marked paid only after Stripe confirms it. This is already the rule.

### 4.8 Privacy and Terms

- `/privacy` and `/terms` hold a plain-language **draft**, marked as a draft and hidden from search engines (LAUNCH_READINESS §5).
- **To finish:**
  1. Fill in the points the draft leaves open (legal entity, privacy contact, how long orders are kept, refund and uncollected-order wording, allergens, liability, minimum age).
  2. Have a lawyer review both texts.
  3. Set `placeholder: false` and `updated` in `apps/web/src/content/legal.ts`.
- **Still missing:** a way to delete or anonymise a customer on request. The privacy notice promises it, so until a tool exists, deletion is a written manual procedure.

### 4.9 Go / no-go for production

All must be yes:
- [ ] CI green on the release commit, and the full e2e suite run (§4.1)
- [ ] Staging released through the Deploy workflow; smoke test passed; emails arrive (G-4); CAPTCHA works; cron jobs run
- [ ] Restore rehearsal (G-3) and rollback rehearsal (G-8) done on staging
- [ ] Sentry set, with alerts; uptime monitor set
- [x] Decisions D-1 to D-10 made (2026-12-26)
- [x] The four chosen changes built and tested: D-5 (only a platform admin registers a shop server), D-6 (no counter settlement during a chargeback), D-8 (3-day online horizon), D-9 I-2 (customer search only below manager). Migration 0160, ADR-145, fix log §8
- [ ] Privacy and Terms approved, and a deletion procedure written
- [ ] Remaining gates G-1, G-6, G-7 and G-10 (LAUNCH_READINESS §1)
- [ ] Your explicit approval to deploy production

---

## 5. Decisions (made by the owner, 2026-12-26)

The owner decided all ten on 2026-12-26; each choice is recorded in [`MAKOLA_OWNER_DECISIONS.md`](MAKOLA_OWNER_DECISIONS.md).
- **Kept as built:** D-1, D-2, D-4, D-7 and D-10. D-3 is also kept, as a staff procedure.
- **D-9:** R-129 and R-65 kept; I-2 changes (below).
- **Built 2026-12-26** (migration 0160, ADR-145, fix log §8): D-5 (C), D-6, D-8 (3 days) and D-9 (I-2, search only).

The table below is the original recommendation for each.

| # | Decision | Recommendation, in short |
|---|---|---|
| D-1 | Voiding a till sale after the goods were handed over (MAK-008) | No void after handover; a write-off needs a manager's approval and shows in Finance |
| D-2 | Uncollected Store goods and stock (MAK-012) | Tracked Store items in an uncollected part go back to stock automatically; Kitchen food does not |
| D-3 | Shelf counts during trading (MAK-013) | Compare the count with on hand plus open orders, and post only the difference |
| D-4 | Kept charges in sales, tax and payment reports (MAK-020) | A separate "Kept charges" line, with its own tax, confirmed with your accountant |
| D-5 | Shop server: who receives staff sign-in data | Keep the rule as built (admins never sent to a shop server); consider allowing only platform admins to register one |
| D-6 | A refused refund while a chargeback is open | Refuse a counter settlement while a chargeback is open |
| D-7 | One person can order, receive and pay suppliers (MAK-070) | Keep for now; add a second person once others pay suppliers |
| D-8 | How far ahead customers may order; stock held by unpaid orders (MAK-010) | 3 days, plus a cap per item online |
| D-9 | Re-confirm accepted risks R-129, I-2, R-65 (MAK-032, 072, 051) | Keep R-129 and R-65 for launch; limit customer lookup for till staff |
| D-10 | "Soon" labels on launch day (MAK-076) | Hide Delivery and Pay online from customers; keep in Admin |

---

## 6. Open items and known limits

- **MAK-004 is open:** hosted environments and the rehearsals need your accounts (§4).
- **The P2 and P3 items in the audit are not started.** They are listed in the fix log, §5. Most important after launch:
  - MAK-033 to MAK-037 (refund reporting, disputes, failed webhooks shown to staff);
  - MAK-050 (checkout's message after a network error);
  - MAK-063 and MAK-064 (accessibility);
  - the shop-server items (MAK-026, 027, 052, 059), before any shop server is used.
- **Local only:**
  - The custom role `kk` causes three local pgTAP failures; delete it in Admin → Staff → Roles, or leave it.
  - During testing, one local test order (MK-261226-5025) was placed and then cancelled.
  - The shared dev server on :3000 serves an older in-memory copy of the cart code. Restart it.
  - The local email container (`supabase_edge_runtime_makola-rev`) stopped 36 hours ago, and 227 emails are queued. Starting it sends them all to the local mail catcher.
  - A leftover shop-server site (`houston-bellfort`, provisioning) from another test run is in the local database.
- **No offline operation is claimed.** Printing (M3b) is not in the launch, and the shop server stays off until its items are done.
