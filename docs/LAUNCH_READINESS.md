# Launch readiness (M3.8)

Written for: the owner and whoever runs the platform day to day. Everything here can be done from the Supabase, Vercel and Cloudflare dashboards, a terminal in this repository, and the location itself. Engineering details are in [ADR-077](DECISIONS.md) and [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md).

**Status (2026-12-21).** The software side of M3.8 is built and tested locally. The launch gates that need the owner's accounts, people or premises are open. They are listed in §1 with what each one needs.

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

---

## 1. Launch gates: where each one stands

The gates are defined in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md#launch-gates-k1). The Kitchen does not take real orders until every one is green.

| Gate | What it needs | Status | Who |
|---|---|---|---|
| **G-1** Tax | The accountant confirms the Houston sales tax rate, what is taxable (prepared food, drinks, the delivery fee) and the rounding (Q-04). The seeded rate is a placeholder. There is no Admin screen for tax yet: the engineer enters the confirmed rate in `public.tax_rates` with a migration, and the order core applies it to every order | **Open** | Owner and accountant; engineer enters it |
| **G-2** Tests green | Every pgTAP, unit and end-to-end suite green on `main` | Green locally (2026-12-21); needs the repository on GitHub so CI runs (R-32) | Owner pushes; CI runs |
| **G-3** Restore drill | The drill in §3, on staging, within 14 days of launch | **Open**: needs the staging project (M1.9 step 4) | Owner, or the engineer with the owner's access |
| **G-4** Email | Custom SMTP set up; a confirmation and a "ready" email arrive in real inboxes (Q-39) | **Open**: needs the SMTP account (M1.9 step 11) | Owner |
| **G-5** Rate limits and bots | Sign-in, sign-up, password reset and pairing limits hold under parallel bursts; bot protection ready | **Green locally**: `pnpm load:rate-limits` passes (§8). Turnstile is built and off (§7). Re-run the load test against staging once | Engineer |
| **G-6** MFA | Every account with Manager, Location manager or Admin has enrolled an authenticator app | **Open**: the real accounts are created at launch (M3.9) | Each manager, checked by the owner |
| **G-7** Walkthrough | The owner places, prepares, hands over and refunds orders end to end ([PROJECT_MASTER §9](PROJECT_MASTER.md)) | **Open** | Owner |
| **G-8** Rollback | The rollback in §4 rehearsed once on staging | **Open**: needs staging | Engineer with the owner |
| **G-9** Print soak | Only if printing is in the launch (it is not: Phase 3b) | Not applicable to K1 | — |
| **G-10** Outage fallback | The drill in §6 rehearsed with the staff at the location | **Open**: runbook ready (§6) | Owner and staff |

---

## 2. Uptime monitor (Q-38)

**Decision (owner, 2026-12-21): a free external monitor**, in addition to the GitHub `Uptime` workflow that already runs every 15 minutes once the repository is on GitHub (`scripts/check-uptime.mjs`). The external monitor checks from outside GitHub and sends a text or email within minutes.

**What to monitor.** Each host answers `/api/health`:

| URL | Why |
|---|---|
| `https://makolamarketplace.com/api/health` | The main site |
| `https://kitchen.makolamarketplace.com/api/health` | Online ordering |
| `https://admin.makolamarketplace.com/api/health` | Admin and the KDS |
| `https://pos.makolamarketplace.com/api/health` | The till |

The answer holds no personal data:

```json
{ "status": "ok", "app": "kitchen", "live": true, "env": "production", "version": "…", "database": "ok", "jobs": "ok" }
```

- `status` is `ok`, or `down` with HTTP **503** when the database does not answer within 4 seconds.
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

**What a restore does not bring back:** files outside the database (product photos live in Supabase Storage and are backed up with the project), Vault secrets (re-create `payments_sweep_url`, `payments_sweep_secret` and the email job's secrets, DOMAIN §7.7 step 14), and anything in Stripe (Stripe keeps its own records; after a real restore, compare the day's payments in Stripe with `public.payments`).

**Cloud sync is not a backup.** Even after Phase L, the site server's copy does not replace these backups.

---

## 4. Rollback plan (G-8)

Two kinds of change go out with each release: the app (Vercel) and the database (migrations). They roll back differently.

**App (seconds).** Vercel → Deployments → the last good production deployment → *Promote to production* (or `vercel rollback`). Pages and APIs switch back immediately. Rehearse this on staging.

**Database (forward only).** Migrations are never undone by hand and never edited once applied. To undo a bad change:
1. Roll the app back first if the new app depends on the new schema.
2. Write a new migration that reverses the change (for example, restore a function's previous body from the migration before it).
3. Test it locally (`pnpm db:test`), push to `staging`, check, then merge to `main` and approve.

If data was damaged, restore to a new project (§3) at a time before the change and copy back only the affected rows. Do not restore over production.

**Rehearsal (G-8):** on staging, deploy a harmless change, roll the app back in Vercel, then ship a forward-fix migration through the normal pipeline. Record how long each step took.

---

## 5. Privacy notice and terms: what the platform collects

**Owner decision (2026-12-21): the owner supplies the text.** The pages exist at `/privacy` and `/terms` on the main site, linked from its footer, the sign-up page and checkout. Until the text is in, they say "This page is being written" and ask search engines not to index them. To publish, paste the text into `apps/web/src/content/legal.ts` (instructions at the top of that file) and deploy.

Have a lawyer review both before launch. These are the facts the privacy notice must cover:

**From customers:**
- **Account:** first and last name, email, password (stored only as a one-way hash by Supabase Auth). Optionally Google sign-in (off at launch), which shares name and email from Google.
- **Guest checkout:** name, email and phone for the order, so the Kitchen can contact them and send order emails.
- **Orders:** items, notes, pickup time, totals, status history, and which outlet prepared them. Kept for the business's records (tax law sets the minimum; the owner decides the maximum).
- **Payments:** card payments go to Stripe on Stripe's own form. Makola stores the payment status, amount, Stripe's reference, and the card brand and last 4 digits. Makola never sees or stores the card number.
- **Staff notes** about a customer (for example allergies), visible to staff in every division.
- **Emails sent:** order confirmations, "ready for pickup", cancellations and refunds, and account emails (confirm address, reset password). No marketing email is sent.
- **Security records:** sign-in attempts are kept for one day, with the email and network address stored only as one-way hashes, to stop password guessing. Admin actions are recorded in an audit log with a hashed network address.
- **Error reports** (Sentry, when on): technical details of errors, with names, emails, phones and addresses removed before sending.

**Stored in the browser (cookies and local storage):**

| Name | What | How long |
|---|---|---|
| `mk-cust` | The customer's sign-in session (HttpOnly) | Until sign-out or expiry |
| `mk-cart` | The cart | 30 days |
| `mk-orders` | A guest's own order links, so the order page needs no token in its address (HttpOnly) | 30 days |
| `mk-cust-code-verifier`, `mk-oauth-next` | Used only during Google sign-in | Minutes |
| `makola:kitchen-favorites` (local storage) | Dishes the customer saved | Until cleared |
| Turnstile (when on) | Cloudflare's check that the visitor is not a bot, on sign-up and guest checkout | Per Cloudflare's policy |

Staff screens and paired devices use their own cookies (`mk-staff`, `mk-staffx`, `mk-device`, `mk-admin-division`) and one local setting (`makola.orders.sound`); none concern customers.

**Service providers (processors):** Supabase (database, sign-in; US region), Vercel (hosting), Stripe (card payments, when on), the SMTP provider (email, Q-39), Cloudflare (DNS; Turnstile when on), Sentry (error reports, when on), Google (sign-in, when on).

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

**Owner decision (2026-12-21): throttle now, Turnstile built and off.** Sign-in, sign-up and password reset are already limited per email and per network address (ADR-077). Cloudflare Turnstile is a free check on **sign-up** and **guest checkout** that most people never notice. It is ready but switched off, because it adds a third party to those pages.

**Turn it on** if fake sign-ups or fake guest orders appear:
1. Cloudflare dashboard → Turnstile → Add site: the domains `kitchen.makolamarketplace.com` and `store.makolamarketplace.com`; widget mode *Managed*.
2. In Vercel (Production): set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the site key) and `TURNSTILE_SECRET_KEY` (the secret key). Both are needed; with only one, it stays off.
3. Redeploy. Sign up once with a test address to check.

To turn it off again, remove either variable and redeploy.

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

**Against staging** (once it exists): `MAKOLA_E2E_ROOT=staging.makolamarketplace.com MAKOLA_E2E_SCHEME=https pnpm test:deployed`, then the browser checks in [DOMAIN §7.6](DOMAIN_AND_ENVIRONMENT_SETUP.md#76-go-live-order-m19-and-the-kitchen-launch) step 3.
