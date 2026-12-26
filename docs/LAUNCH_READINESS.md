# Launch readiness (M3.8)

Written for: the owner and whoever runs the platform day to day. Everything here can be done from the Supabase, Vercel and Cloudflare dashboards, a terminal in this repository, and the location itself. Engineering details are in [ADR-077](DECISIONS.md) and [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md).

**Status (2026-12-22).** The software side of M3.8 is built and tested locally, and the pre-deployment audit and its follow-up are done (ADR-081). The launch gates that need the owner's accounts, people or premises are open. They are listed in §1 with what each one needs. The deployment itself is one numbered path in [DOMAIN_AND_ENVIRONMENT_SETUP.md §7](DOMAIN_AND_ENVIRONMENT_SETUP.md#7-deployment-guide-from-no-accounts-to-live-and-checked).

**On launch day itself**, use the one-page checklist [LAUNCH_DAY.md](LAUNCH_DAY.md).

Contents:
1. [Launch gates: where each one stands](#1-launch-gates-where-each-one-stands)
2. [Uptime monitor (Q-38)](#2-uptime-monitor-q-38)
3. [Backup and restore drill (G-3)](#3-backup-and-restore-drill-g-3)
4. [Rollback plan (G-8)](#4-rollback-plan-g-8)
5. [Privacy notice and terms: what the platform collects](#5-privacy-notice-and-terms-what-the-platform-collects)
6. [Internet outage: the manual fallback (G-10, ADR-039)](#6-internet-outage-the-manual-fallback-g-10-adr-039)
7. [Bot protection (Turnstile)](#7-bot-protection-turnstile)
8. [Checks to run before launch](#8-checks-to-run-before-launch)
9. [Production go / no-go](#9-production-go--no-go)

---

## 1. Launch gates: where each one stands

The gates are defined in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md#launch-gates-k1). No real orders are taken until every one is green. **Since 2026-12-22 the Kitchen and the Store launch together (ADR-083):** the gates cover both, and Phase 5 (M5.1 to M5.7) must be done first. G-6, G-7 and G-10 include the Store's managers, a mixed food and grocery order, and the Store's staff.

| Gate | What it needs | Status | Who |
|---|---|---|---|
| **G-1** Tax | The Houston sales tax rate, what is taxable (prepared food, drinks, the delivery fee) and the rounding (Q-04). The order core applies the stored rate to every order | **Met for the Kitchen (2026-12-22):** the owner confirmed 8.25% on prepared food, and the production seed loads it marked confirmed. **Open for the Store:** the grocery categories are unconfirmed, and must be confirmed before the joint launch. Since 2026-12-23 (ADR-098) the admin can add a category (for example soft drinks and candy, which Texas taxes) and delete one. A rate is checked, changed or confirmed in Admin → Administration → Settings → Sales tax (admin only, with the authenticator code); history is kept | Owner; check the screen after the first sign-in (DOMAIN §7.10 step 43) |
| **G-2** Tests green | Every pgTAP, unit and end-to-end suite green on `main` | Green locally (2026-12-21); needs the repository on GitHub so CI runs (R-32) | Owner pushes; CI runs |
| **G-3** Restore drill | The drill in §3, on staging, within 14 days of launch | **Open**: needs the staging project (DOMAIN §7.3) | Owner, or the engineer with the owner's access |
| **G-4** Email | Custom SMTP set up; a confirmation and a "ready" email arrive in real inboxes (Q-39) | **Open.** Provider chosen (owner, 2026-12-22): the business's Google Workspace, port 465, with an app password, sending as `orders@makolamarketplace.com`. Still to do: the alias and the app password, Google added to the domain's SPF record, and DKIM turned on (DOMAIN §7.4 steps 10 and 11, §7.7 step 27). Without SPF and DKIM many emails would land in spam (R-73) | Owner |
| **G-5** Rate limits and bots | Sign-in, sign-up, password reset and pairing limits hold under parallel bursts; bot protection ready | **Green locally**: `pnpm load:rate-limits` passes (§8). Turnstile is on for launch, with CAPTCHA protection at Supabase Auth (§7, ADR-081); the widget and its two keys are still to be created (DOMAIN §7.4 step 12). Re-run the load test against staging once | Engineer |
| **G-6** MFA | Every account with Manager, Location manager or Admin has enrolled an authenticator app | **Open**: the real accounts are created at launch (M3.9) | Each manager, checked by the owner |
| **G-7** Walkthrough | The owner places, prepares, hands over and refunds orders end to end ([PROJECT_MASTER §9](PROJECT_MASTER.md)) | **Open** | Owner |
| **G-8** Rollback | The rollback in §4 rehearsed once on staging | **Open**: needs staging | Engineer with the owner |
| **G-9** Print soak | Only if printing is in the launch (it is not: Phase 3b) | Not applicable to K1 | — |
| **G-10** Outage fallback | The drill in §6 rehearsed with the staff at the location | **Open**: runbook ready (§6) | Owner and staff |

---

## 2. Uptime monitor (Q-38)

**Decision (owner, 2026-12-21): a free external monitor**, in addition to the GitHub `Uptime` workflow that runs every two hours once the repository is on GitHub, to stay inside a Free plan's Actions minutes (`scripts/check-uptime.mjs`). The external monitor checks from outside GitHub and sends a text or email within minutes.

**What to monitor.** Each host answers `/api/health`:

| URL | Why |
|---|---|
| `https://makolamarketplace.com/api/health` | The main site |
| `https://kitchen.makolamarketplace.com/api/health` | Online ordering |
| `https://store.makolamarketplace.com/api/health` | Groceries (from the joint launch, ADR-083) |
| `https://admin.makolamarketplace.com/api/health` | Admin and the KDS |
| `https://pos.makolamarketplace.com/api/health` | The till |

The answer holds no personal data:

```json
{ "status": "ok", "app": "kitchen", "live": true, "env": "production", "database": "ok", "server": "ok", "jobs": "ok", "turnstile": "on", "version": "…" }
```

- `status` is `ok`, or `down` with HTTP **503** when the database does not answer within 4 seconds, or when `server` is `down`.
- `server` is `down` when the server's secret key is missing or refused. The menu still loads, but nobody can sign in.
- `turnstile` is `on` when both Turnstile keys are set. The deploy check expects `on`.
- `jobs` is `late` when a scheduled job that runs every minute has not succeeded for 5 minutes, or when an email has waited more than 15 minutes to be sent. Late jobs mean, for example, that unpaid orders are not cancelled and "ready" emails are not going out. The site itself still works, so the HTTP code stays 200.

**Setting it up (about 10 minutes, UptimeRobot or Better Stack free plan).**
1. Create the account with the business email.
2. For each URL above, add an **HTTP(s) – keyword** monitor, every 5 minutes:
   - alert when the keyword `"status":"ok"` is **missing** (this also catches the 503);
   - on the Kitchen URL, add a second keyword monitor that alerts when `"jobs":"late"` is **present**.
3. Alert contacts: the owner's phone (SMS or the app) and email. Add the person on call during opening hours.
4. Optional: a public status page with the main site and Kitchen monitors only.

**When it alerts.** Open the URL in a browser. `"database":"down"`: check [status.supabase.com](https://status.supabase.com) and the Supabase project's health page. The site's own error: Vercel → Deployments → the current deployment's logs. `"jobs":"late"`: Supabase → Integrations → Cron → the job's recent runs. If ordering is down at the location during service, follow §6.

---

## 3. Backup and restore drill (G-3)

Production uses Supabase's paid plan with point-in-time recovery (Q-38). Backups are taken by Supabase; the drill proves we can get data back **into a separate project** without touching production. Do it on staging first, then repeat it every quarter.

**Drill (about 1 hour):**
1. On staging, place two test orders (one online, one at the till) and note their numbers and the time.
2. In Supabase → Project settings → Add-ons, confirm point-in-time recovery is on (production) or note the latest daily backup (staging).
3. Restore to a **new** project: Supabase → Database → Backups → *Restore to a new project*, choosing a time after the two orders. Never restore over the live project.
4. In the restored project's SQL editor, check:
   ```sql
   select count(*) from public.orders;
   select daily_number, status, total_cents from public.orders order by placed_at desc limit 5;
   select count(*) from auth.users;
   select jobname, active from cron.job order by 1;
   ```
   The two test orders are there, with the same numbers and totals.
5. Write in the launch log: the date, the restore time chosen, how long the restore took, and the counts.
6. Delete the restored project.

**What a restore does not bring back** (corrected 2026-12-26, MAK-041 and MAK-042):
- **Files in Supabase Storage.** Database backups and point-in-time recovery hold the `storage.objects` rows, not the files. A restored project has no product photos, asset files, invoices or private uploads (buckets `product-images`, `asset-files`, `stock-invoices`, `private-uploads`). Back them up separately, at least weekly and before each release that touches them, for example `supabase storage cp -r ss:///product-images ./backup/product-images --remote=<ref> --experimental` for each bucket. Copy them back the same way after a restore. The drill below includes one bucket.
- **Vault secrets.** `Deploy` writes only the email job's secrets (`notify_outbox_url`, `notify_outbox_secret`). Re-create the payments job's secrets **by hand** (`payments_sweep_url`, `payments_sweep_secret`, and `payments_sweep_host` if used; DOMAIN §4.3 and §7.13). Until then card payments never expire and refunds are not sent. Since 0159 the health check reports the jobs as `late` once that work has waited five minutes (ADR-143).
- **The app's link to the project.** The production project ref is fixed in `packages/config/src/deployments.ts` (`PRODUCTION_PROJECT_REF`) and in `SUPABASE_PROJECT_REF`. Moving to a restored project means changing both and redeploying: allow about an hour, and rehearse it in the drill.
- **Anything in Stripe.** Stripe keeps its own records. After a real restore, compare the day's payments in Stripe with `public.payments`.

**Drill addition (MAK-042):** copy one small bucket (`asset-files`) out of the live project and into the restored one, and open one file through the restored project.

**Cloud sync is not a backup.** Even after Phase L, the site server's copy does not replace these backups.

---

## 4. Rollback plan (G-8)

Two kinds of change go out with each release: the app (Vercel) and the database (migrations). They roll back differently.

**App (seconds).** Vercel → Deployments → the last good production deployment → *Promote to production* (or `vercel rollback`). Pages and APIs switch back immediately. Rehearse this on staging.

**Every migration keeps the previous release working (MAK-022, ADR-144).** `Deploy` applies migrations a few minutes before the new app is live, and *Promote to production* above pairs the previous app with the new schema. Both are safe only when the schema still serves the previous app (expand, migrate, contract):
- a replaced `api` function keeps its old signature as a thin wrapper for one release, and is dropped in a later one;
- a `public` table, view or column the running app reads is renamed or dropped only once no released app reads it.

`pnpm check:migrations` (part of `pnpm check`, so CI) refuses a new migration that drops or renames one of these, unless the file says why it is safe on a line `-- compat: <reason>`. Migrations up to 0159 predate any release and are not checked.

**Database (forward only).** Migrations are never undone by hand and never edited once applied. To undo a bad change:
1. Roll the app back first if the new app depends on the new schema.
2. Write a new migration that reverses the change (for example, restore a function's previous body from the migration before it).
3. Test it locally (`pnpm db:test`), push to `staging`, check, then merge to `main` and approve.

If data was damaged, restore to a new project (§3) at a time before the change and copy back only the affected rows. Do not restore over production.

**Rehearsal (G-8):** on staging, deploy a harmless change, roll the app back in Vercel, then ship a forward-fix migration through the normal pipeline. Record how long each step took.

---

## 5. Privacy notice and terms: what the platform collects

**Owner decision (2026-12-22): a starter draft, then the owner's approval.** (On 2026-12-21 the owner was to supply the text.) Both pages now hold a plain-language draft based on what the platform really does: `/privacy` and `/terms` on the main site, linked from its footer, the sign-up page and checkout. Each page says "This page is being written. The text below is a draft and may change before it is final" and asks search engines not to index it. **Still a launch gate:** the owner, and then a lawyer, reviews the text. To publish, correct the text in `apps/web/src/content/legal.ts`, set `updated` to the approval date, set `placeholder` to false, and deploy (instructions at the top of that file).

Points the draft leaves for the owner to confirm: the legal entity's name; a contact for privacy requests (the draft gives the restaurant's address and phone, no email); how long orders are kept; the refund when the restaurant cancels a paid order, and the stance on uncollected orders; the allergen wording; the limitation of liability; a minimum age for ordering.

Have a lawyer review both before launch. These are the facts the privacy notice must cover; the draft follows them. Keep the two in step:

**From customers:**
- **Account:** first and last name, email, password (stored only as a one-way hash by Supabase Auth). Optionally Google sign-in (off at launch), which shares name and email from Google.
- **Guest checkout:** name, email and phone for the order, so the Kitchen can contact them and send order emails.
- **Orders:** items, notes, pickup time, totals, status history, and which outlet prepared them. Kept for the business's records (tax law sets the minimum; the owner decides the maximum).
- **Payments:** card payments go to Stripe on Stripe's own form. Makola stores the payment status, amount, Stripe's reference, and the card brand and last 4 digits. Makola never sees or stores the card number.
- **Staff notes** about a customer (for example allergies), visible to staff in every division.
- **Emails sent:** order confirmations, "ready for pickup", cancellations and refunds, and account emails (confirm address, reset password). No marketing email is sent. The record of a sent email is deleted after 90 days.
- **Security records:** sign-in attempts are kept for one day, with the email and network address stored only as one-way hashes, to stop password guessing. Admin actions are recorded in an audit log with a hashed network address.
- **Error reports** (Sentry, when on): technical details of errors. Before sending, cookies, request headers and bodies, the signed-in user, query strings and tokens in addresses are removed, and email addresses and phone numbers are masked. An error message can still contain a name or a street address, since no pattern finds those reliably (MAK-046).

**Stored in the browser (cookies and local storage):**

| Name | What | How long |
|---|---|---|
| `mk-cust` | The customer's sign-in session (HttpOnly) | Until sign-out or expiry |
| `mk-cart` | The cart | 30 days |
| `mk-orders` | A guest's own order links, so the order page needs no token in its address (HttpOnly) | 30 days |
| `mk-cust-code-verifier`, `mk-oauth-next` | Used only during Google sign-in | Minutes |
| `makola:kitchen-favorites` (local storage) | Dishes the customer saved | Until cleared |
| Turnstile | Cloudflare's check that the visitor is not a bot, on sign-in, sign-up, password reset and guest checkout (on for launch, ADR-081) | Per Cloudflare's policy |
| Google Maps | The map window on the main site, the Kitchen and the Store. It loads from www.google.com only when the visitor opens it; Google then sees their IP address and may set its own cookies | Per Google's policy |

Staff screens and paired devices use their own cookies (`mk-staff`, `mk-staffx`, `mk-device`, `mk-admin-division`) and one local setting (`makola.orders.sound`); none concern customers.

**Service providers (processors):** Supabase (database, sign-in; US region), Vercel (hosting), Stripe (card payments, when on), Google Workspace (email, Q-39), Cloudflare (DNS and Turnstile), Sentry (error reports, when on), Google (sign-in, when on; the map, when a visitor opens it).

**Not collected:** precise location, advertising identifiers, analytics or tracking cookies.

**The terms of service should cover at least:** who sells (the business's legal name and address), ordering and pickup (pickup times are estimates; uncollected orders are cancelled after the outlet's collection deadline), cancellation (the customer can cancel within the outlet's cancel window; staff may cancel, for example when an item runs out), refunds (to the original card for card payments), prices and tax (as shown at checkout; the server's price is final), allergies (ask the Kitchen; the menu cannot guarantee the absence of allergens), accounts (one per person, the customer keeps their password safe), blocking online orders after abuse, and governing law (Texas).

---

## 6. Internet outage: the manual fallback (G-10, ADR-039)

**Be honest with staff:** the till, the KDS and online orders all need the internet. **Nothing works offline.** When the connection at the location drops, staff switch to paper until it returns. (Offline operation is Phase L; until L6 passes, this runbook is the plan.)

**Keep at the counter, always:** a numbered paper order pad, pens, the standalone card terminal (charged) or the card reader's offline mode if it has one, cash float, and a printed copy of this section.

**How to tell it is the internet, not the platform:** the till shows its offline banner, and other websites do not load on the same Wi-Fi. If other websites load but Makola does not, it is the platform: the owner checks the uptime monitor (§2). The steps below are the same either way.

**During the outage**
1. **The shift lead calls it**: "We are on paper." Note the time on the first pad sheet.
2. **Take orders on the numbered pad.** Write each line, the total from the printed menu prices, and the payment method. Give the customer the pad number.
3. **Take payment** in cash or on the standalone card terminal. Write the card terminal's approval code on the pad sheet.
4. **Call the order to the kitchen** and hand them the carbon copy. The kitchen works from paper; the KDS will not update.
5. **Online orders placed before the outage** are already on the KDS screens if they loaded; finish them. New online orders cannot reach the Kitchen if the cloud is unreachable; if the outage will last, pause online orders from any phone with mobile data (Admin → Ordering → Pause online orders), so customers are not left waiting.

**When the connection returns**
6. Check the KDS screens reconnect (they reload by themselves; if one shows "not paired", ask a manager for a new pairing code). Check the till signs back in.
7. **Enter every paper order in the till**, in pad order, choosing the payment method actually used and adding the note **"Entered after outage"**. The kitchen bumps them straight to completed on the KDS. This keeps sales, tax and stock right.
8. Reopen online orders if they were paused.
9. The shift lead writes in the launch log: start and end time, number of paper orders, and anything that went wrong. Keep the pad sheets with the day's cash-up.

**Rehearsal (G-10, about 30 minutes, before launch and after each new hire group):** during a quiet hour, the lead unplugs the router. Staff run steps 1–4 with two pretend orders and one real card payment on the standalone terminal (refunded after), then plug the router back in and run steps 6–9. The owner watches and records how long the re-entry took and any confusion. G-10 is green when the team has done it once without help.

**Recommended:** an internet connection with automatic mobile (LTE/5G) failover at the location (Q-20). It keeps everything working through most local outages.

---

## 7. Bot protection (Turnstile)

**Owner decision (2026-12-22): Turnstile is on for launch** (ADR-081; on 2026-12-21 it was built and left off). Two things work together:

- **The check customers meet.** Cloudflare Turnstile runs on customer **sign-in**, **sign-up**, **password reset** and **guest checkout**. Most people never notice it. Staff sign-in and the till have no check of this kind: a till must not depend on Cloudflare, and staff sign-in has its own limits and the authenticator code.
- **The lock behind it.** Supabase Auth has CAPTCHA protection on. It refuses a sign-in, sign-up or reset that does not come from the app's server, so a script cannot skip the app's limits by talking to Supabase directly. The limits per email and per network address (ADR-077) stay.

**Setting it up** is part of the deployment: one widget for `makolamarketplace.com` (DOMAIN §7.4 step 12), its two keys in Vercel (step 18) and the secret key as a GitHub secret (step 24). `/api/health` shows `"turnstile":"on"`, and the deploy check fails if it is off.

**If customers report "We could not check that you are not a robot":** one customer, ask them to reload or try another browser. Everyone, the two keys in Vercel do not belong to the same widget (DOMAIN §10).

**What it does not cover:** a guest order sent straight to the database by a script (R-66). The fast switch for fake guest orders is Admin → Location → Ordering → guest checkout off.

**Turning it off in an emergency:** remove either Turnstile variable in Vercel and redeploy (the check customers meet goes away; the `Deploy` run then ends with "Turnstile is off" at its last step, after the new version is already live), and turn off "Enable Captcha protection" in Supabase → Authentication → Attack Protection only if sign-in itself fails with a captcha error. Tell the developer: the next `Deploy` run turns the Supabase setting on again.

---

## 8. Checks to run before launch

From a terminal in this repository, against the local stack (`pnpm db:start`, `pnpm dev`):

| Command | Checks |
|---|---|
| `pnpm db:test` | Every database rule, including the access matrix (who can read and call what) |
| `pnpm db:concurrency` | Parallel orders get distinct numbers |
| `pnpm load:rate-limits` | Parallel bursts cannot get past the sign-in, sign-up, reset and pairing limits |
| `pnpm test` | Unit tests |
| `pnpm exec playwright test` | End-to-end, including the `security` project (headers and no CSP violation on any page) and the `a11y` project (axe on the main screens) |
| `pnpm audit --prod` | Known vulnerabilities in dependencies |

**Against staging** (once it exists): `MAKOLA_E2E_ROOT=staging.makolamarketplace.com MAKOLA_E2E_SCHEME=https pnpm test:deployed`, then the browser checks in [DOMAIN §7.8](DOMAIN_AND_ENVIRONMENT_SETUP.md#78-staging) step 34.

---

## 9. Production go / no-go

Moved here from the final verification report of 2026-12-26 (kept in git history; last present in commit `9593fde`). Production is deployed only when every line is yes:
- [ ] CI green on the release commit, with the full end-to-end suite.
- [ ] Staging released through the Deploy workflow: smoke test passed, emails arrive (G-4), CAPTCHA works, the scheduled jobs run.
- [ ] Restore drill (G-3, §3) and rollback rehearsal (G-8, §4) done on staging.
- [ ] Sentry set, with alerts for new issues and error spikes sent to a phone; the uptime monitor set (§2). Treat `NEXT_PUBLIC_SENTRY_DSN` as required in production: error reports alert no one without it.
- [x] The owner's decisions on the audit made and built (2026-12-26, ADR-145).
- [ ] Privacy notice and terms finished and approved (§5): the open points filled in, a lawyer's review, then `placeholder: false` and `updated` in `apps/web/src/content/legal.ts`. Write the procedure for deleting or anonymising a customer on request: the notice promises it, and there is no tool yet.
- [ ] The remaining gates G-1, G-6, G-7 and G-10 (§1).
- [ ] The owner's explicit approval to deploy production.

**Secrets.** `SUPABASE_SECRET_KEY` is server-only, and no secret goes in a `NEXT_PUBLIC_` variable. Preview deployments (`*.vercel.app`) never point at the production database (MAK-075). Rotate any key that was ever pasted into a chat, an issue or a file outside `.env.local`.

**Recommended change to the Deploy workflow** (not made: release machinery is the owner's to approve). Build the app before `db push`, so a failed build stops the release before the schema changes. After a schema change, run the previous release's smoke test against staging.

**Launch week.**
- Each day for the first two weeks, check Admin's job warnings, the Unpaid list, the refund attempts in Finance, and `sync.failures` once a shop server exists.
- If something goes wrong:
  1. Check `/api/health` and Sentry.
  2. If ordering is unsafe, pause online ordering in Admin → Location → Ordering; the menus tell customers.
  3. If the platform is down, use the manual fallback (§6). Do not promise offline ordering.
  4. If the release caused it, roll the app back (§4).
  5. Write a short note: what happened, when, and what changes.
- Keep a named person on call for launch week.

**Before switching card payment on.** It is off for launch. First, on staging with Stripe test keys, set up the webhook and the payments job (DOMAIN §7.13) and run the `payments` end-to-end project. Check:
- a paid order;
- an abandoned payment, which expires and cancels;
- a full refund and a part refund;
- a refund that fails and is retried, never paid twice;
- a late payment after a cancel, refunded automatically.

Then check that Admin → Settings → Online payments names the right Stripe account and lists nothing missing. Only then, with live keys, place one small real order and refund it. An order is marked paid only after Stripe confirms it.
