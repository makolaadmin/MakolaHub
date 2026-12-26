# Deploy and set up Makola

One path from "no accounts" to "open for business". Follow it top to bottom and tick as you go.

- **[You]** marks a step that needs your accounts, payment details or DNS access.
- Commands are for PowerShell, run in the repository folder.
- Keep one private note (a password manager entry) for the values you collect: **your note**. Never paste a secret into a file, a chat or an email; secrets go only into the dashboards named here.

More detail when you need it: [every variable explained](DOMAIN_AND_ENVIRONMENT_SETUP.md#4-environment-variables-and-secrets), [the Supabase settings](DOMAIN_AND_ENVIRONMENT_SETUP.md#5-supabase-configuration), [error messages and fixes](DOMAIN_AND_ENVIRONMENT_SETUP.md#10-troubleshooting), [the drills](LAUNCH_READINESS.md), and [running it on your own PC](DOMAIN_AND_ENVIRONMENT_SETUP.md#3-local-development).

Nothing here has run against the hosted accounts yet. Every command was checked against the installed tools, and everything testable without the accounts passed locally on 2026-12-26. The first staging deployment proves the rest, with nothing at stake.

## 1. How it works

- **Vercel** hosts the app: one project, five hostnames. **Supabase** holds the database, sign-in, files, the order-email function and the scheduled jobs. **Cloudflare** holds DNS only. **Google Workspace** sends the email.
- **Two environments**, each with its own Supabase project: staging (`*.staging.makolamarketplace.com`) and production (`makolamarketplace.com`). Everything goes to staging first.
- **Deploys come only from GitHub Actions.** A push to `staging` runs CI, then deploys staging by itself. Production is started by hand: Actions → **Deploy** → Run workflow → branch `main` → type `deploy production`. It refuses unless CI passed for that exact commit.
- **Each deploy:** migrations → order emails → Supabase auth settings → the app → a smoke test. A failed step stops the rest, and every step is safe to re-run ([If a deploy step fails](#11-if-a-deploy-step-fails)).
- **The launch switch** is the Vercel variable `MAKOLA_LIVE_APPS` on production. An app not listed shows "… is opening soon".

**Running costs:** Supabase Pro, about $35 a month for both projects; Vercel Pro; GitHub's free plan (about 2,000 Actions minutes a month: a release uses about 100, the uptime check about 400). Turnstile, UptimeRobot and Sentry are free at this size.

## 2. Accounts [You]

1. **Tools.** `node --version` (24 or later), `pnpm --version` (11 or later), then `pnpm install`.
2. **GitHub** → the repository → Settings → Actions → General → **Allow all actions and reusable workflows**. The Actions tab then lists CI, Deploy and Uptime.
3. **Supabase** (supabase.com): an organization `Makola` on the **Pro** plan. Create two projects, each with a generated password saved in your note, region **East US (North Virginia)**, compute Micro:
   - `makola-platform-prod`
   - `makola-platform-staging`

   For each project, copy into your note:

   | Value | Where |
   |---|---|
   | Project ref (20 letters) | Project Settings → General → Project ID |
   | Project URL | Project Settings → Data API |
   | Publishable key (`sb_publishable_…`) | Project Settings → API Keys |
   | Secret key (`sb_secret_…`) | Project Settings → API Keys → Secret keys (create one named `vercel` if empty) |

   Then your avatar → Account preferences → Access Tokens → new token `github-deploy`: that is `SUPABASE_ACCESS_TOKEN`. Change nothing else in Supabase (and leave "Legacy API keys" on): the Deploy workflow sets the rest.
4. **Email** (Google Workspace; one mailbox sends as `orders@makolamarketplace.com`):
   1. admin.google.com → Directory → Users → the person whose mailbox will send → Alternate email addresses → add `orders`.
   2. In that person's Gmail: Settings → Accounts → Send mail as → add `Makola Kitchen`, `orders@makolamarketplace.com`, "Treat as an alias" ticked.
   3. With 2-Step Verification on for that mailbox: [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → `Makola` → Create. The 16 letters, without spaces, are `SMTP_PASS`. The mailbox's own address is `SMTP_USER`.
   4. admin.google.com → Apps → Google Workspace → Gmail → **Authenticate email** → Generate new record (2048-bit). Keep the `google._domainkey` value for the DNS step and leave the page open.
5. **Turnstile** (the robot check): Cloudflare → Turnstile → Add widget: name `Makola`, hostname `makolamarketplace.com`, mode Managed, pre-clearance No. Copy the **Site key** and **Secret key**.
6. **Sentry**: create a Next.js project and copy its **DSN**. Set alerts for new issues and error spikes, sent to your phone.
7. **Vercel** (vercel.com): a team on the **Pro** plan. Then:

   ```powershell
   npx vercel@69.6.0 login
   npx vercel@69.6.0 project create makola-platform
   ```

   In the project's settings:
   - **Build and Deployment:** Framework Next.js; Root Directory `apps/web`; "Include files outside the root directory" Enabled; Node.js 24.x; leave the commands at their defaults.
   - **Deployment Protection:** Vercel Authentication **Disabled**.
   - **Environments:** Create Environment `staging` (lower case, no Git branch).
   - **Environment Variables:** add each row twice, once for **Production** and once for **staging**. Do not add `MAKOLA_LIVE_APPS` yet.

     | Variable | staging | Production |
     |---|---|---|
     | `MAKOLA_APP_ENV` | `preview` | `production` |
     | `NEXT_PUBLIC_MAKOLA_APP_ENV` | `preview` | `production` |
     | `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | `staging.makolamarketplace.com` | `makolamarketplace.com` |
     | `NEXT_PUBLIC_SUPABASE_URL` | staging Project URL | production Project URL |
     | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | staging publishable key | production publishable key |
     | `SUPABASE_SECRET_KEY` (tick **Sensitive**) | staging secret key | production secret key |
     | `SUPABASE_PROJECT_REF` | staging ref | production ref |
     | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Site key | the same |
     | `TURNSTILE_SECRET_KEY` (tick **Sensitive**) | Secret key | the same |
     | `NEXT_PUBLIC_SENTRY_DSN` | the DSN | the same |

   - **Domains:** add `staging.makolamarketplace.com` and its `kitchen.`, `store.`, `admin.` and `pos.` names with environment **staging**; add `kitchen.`, `store.`, `admin.` and `pos.makolamarketplace.com` with **Production**. Not the root or `www` yet: they move on launch day. Copy the **CNAME target** Vercel shows (specific to your project).
   - Copy `VERCEL_ORG_ID` (Team → Settings → Team ID), `VERCEL_PROJECT_ID` (Project → Settings → Project ID) and `VERCEL_TOKEN` (Account Settings → Tokens → Create, scope: the team).
   - Team → Billing → Spend Management: a budget (for example $50), with "Pause production deployments" **off**.

## 3. Connect the repository

1. **[You]** Make the two order-email secrets. Run this twice; keep one output as `STAGING_NOTIFY_CRON_SECRET` and the other as `PRODUCTION_NOTIFY_CRON_SECRET`:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

2. Record the project refs (they are identifiers, not secrets) and commit:

   ```powershell
   node scripts/set-project-refs.mjs --staging <staging-ref> --production <production-ref>
   pnpm test
   git commit -am "Record the Supabase project refs"
   ```

3. **[You]** GitHub → Settings → Secrets and variables → Actions:
   - **Secrets:** `SUPABASE_ACCESS_TOKEN`, `VERCEL_TOKEN`, `SMTP_USER`, `SMTP_PASS`, `TURNSTILE_SECRET_KEY`, `STAGING_NOTIFY_CRON_SECRET`, `PRODUCTION_NOTIFY_CRON_SECRET`
   - **Variables:** `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `SMTP_HOST` = `smtp.gmail.com`, `SMTP_FROM_ADDRESS` = `orders@makolamarketplace.com`

   The optional ones are [listed here](DOMAIN_AND_ENVIRONMENT_SETUP.md#42-the-pipeline-github--repository--settings--secrets-and-variables--actions).
4. **[You]** Put the work on `main` (the Deploy workflow runs only from `main`'s copy):

   ```powershell
   git status                     # "nothing to commit, working tree clean"
   git switch main
   git merge --ff-only predeploy-hardening
   git push origin main           # runs CI; deploys nothing
   ```

   **Done when** Actions → CI is green for this commit (30 to 45 minutes). If it is red, open the first red step, fix, push again. This is the first run on GitHub's Linux machines, so a fix may be needed; never skip a test.

## 4. DNS [You]

In Cloudflare → `makolamarketplace.com` → DNS:

1. **Export the zone** (Records → Import and Export → Export). This file is your way back from any mistake.
2. **Add these records, all "DNS only" (grey cloud):**

   | Type | Name | Target |
   |---|---|---|
   | CNAME | `staging`, `kitchen.staging`, `store.staging`, `admin.staging`, `pos.staging` | the Vercel CNAME target |
   | CNAME | `kitchen`, `store`, `admin`, `pos` | the same |
   | TXT | `google._domainkey` | the DKIM value Google showed you (Accounts → Email) |

3. **Edit the one SPF record** (TXT on `@` starting `v=spf1`) to `v=spf1 include:_spf.google.com include:_spf.myjoyhosting.com ~all`. Then press **Start authentication** on the Google page.
4. **Touch nothing else:** not `@`, `www`, the MX records, the other TXT records or `_dmarc`. **Never create** a `staff-login` record, a wildcard `*` record or an AAAA record.
5. Run `pnpm check:dns`.

**Done when** it ends with `ok`, Vercel shows "Valid Configuration" on all nine domains, and Google shows "Authenticating email with DKIM" (up to 48 hours). Stuck? An orange-cloud record, or a CAA record that does not allow `letsencrypt.org`.

## 5. Staging

1. **Deploy it:**

   ```powershell
   git switch -c staging
   git push -u origin staging
   ```

   CI runs, then Deploy staging (about 10 minutes after CI). A failed step: see [If a deploy step fails](#11-if-a-deploy-step-fails).
2. **Check the staging Supabase project:**

   | Where | Must show |
   |---|---|
   | Authentication → Sign In / Providers → Email | Confirm email **on** |
   | Authentication → Emails → SMTP Settings | `smtp.gmail.com`, port 465 |
   | Authentication → Attack Protection | Captcha protection **on**, Turnstile |
   | Authentication → URL Configuration | Site URL `https://staging.makolamarketplace.com`, six redirect URLs |
   | Project Settings → Data API | Exposed schemas `public` and `api` only |
   | Edge Functions / Integrations → Cron | `notify-outbox` / 14 jobs |

   And this must answer `captcha_failed` (an answer of `invalid_credentials` means Captcha protection is off):

   ```powershell
   curl.exe -s -X POST "https://<staging-ref>.supabase.co/auth/v1/token?grant_type=password" -H "apikey: <staging-publishable-key>" -H "content-type: application/json" -d '{\"email\":\"nobody@example.com\",\"password\":\"x\"}'
   ```

3. **Load the data:** staging project → SQL Editor → paste and Run `supabase/seed/01_business.sql`, then `supabase/seed/02_catalogue.sql` (the demo menu). **Never run `03_dev_staff.sql` on a hosted project.**
4. **Create your admin** (it asks for the staging secret key, hidden, and prints a temporary password once):

   ```powershell
   node scripts/create-first-admin.mjs --url https://<staging-ref>.supabase.co --root staging.makolamarketplace.com --username <your-username> --name "<Your Name>"
   ```

   Sign in at `https://admin.staging.makolamarketplace.com/sign-in`, choose a password, set up the authenticator app.
5. **Test it like the shop will use it**, in a private browser window:
   - [ ] `pnpm exec playwright install chromium` once, then `$env:MAKOLA_E2E_ROOT="staging.makolamarketplace.com"; $env:MAKOLA_E2E_SCHEME="https"; pnpm test:deployed`: every test passes.
   - [ ] `node scripts/check-uptime.mjs --root staging.makolamarketplace.com --expect-turnstile`: five lines start with `ok`.
   - [ ] Sign up on `kitchen.staging…` with your real address: the confirmation email arrives from `orders@makolamarketplace.com`. `store.staging…` shows you signed in; `admin.` and `pos.` ask for a staff sign-in.
   - [ ] Admin → Devices → Add device: pair a Kitchen display and a Store display (on the screen, `https://admin.staging.makolamarketplace.com/kds/pair`) and a till (`https://pos.staging.makolamarketplace.com/pair`).
   - [ ] Order a dish and a grocery item together. Checkout opens on `staging.makolamarketplace.com` (the main site). One email; the dish appears only on the Kitchen display, the grocery only on the Store display. Accept it in Admin → Orders, mark it ready: the "ready" email arrives.
   - [ ] Sell one item at the till: it appears on the display.
   - [ ] Admin → Staff → Invite staff: they can sign in. Then their Access → Reset two-step sign-in works.
   - [ ] Admin → Administration → Settings → Sales tax: prepared food 8.25%, Confirmed.
6. **Rehearse on staging:** the [restore drill](LAUNCH_READINESS.md#3-backup-and-restore-drill-g-3) and the [rollback](LAUNCH_READINESS.md#4-rollback-plan-g-8). Write both in the launch log.

## 6. Production (customers still see the old site)

1. If you changed anything on `staging` since testing it: `git switch main; git merge --ff-only staging; git push origin main`, and wait for CI.
2. **[You]** Actions → Deploy → Run workflow → `main` → type `deploy production`.
3. Check the production Supabase project with the same table as for staging, with Site URL `https://makolamarketplace.com`. Then:
   - the four app hosts show "… is opening soon";
   - `https://admin.makolamarketplace.com/api/health` shows `"status":"ok"`, `"env":"production"`, `"live":false`;
   - `https://makolamarketplace.com` is still your current site.
4. **Load the business:** production SQL Editor → `supabase/seed/01_business.sql` **only**. This must return `1, 2, 2, 14, 4, 2`:

   ```sql
   select (select count(*) from public.locations), (select count(*) from public.divisions),
          (select count(*) from public.division_locations), (select count(*) from public.division_location_hours),
          (select count(*) from public.tax_rates), (select count(*) from public.inventory_locations);
   ```

5. **Open the staff sites only:** Vercel → Environment Variables → Production → add `MAKOLA_LIVE_APPS` = `landing,admin,pos`, then deploy production again (as in step 2).
6. **Create your admin** with the same command as for staging, using `https://<production-ref>.supabase.co` and `--root makolamarketplace.com`. Sign in at `https://admin.makolamarketplace.com/sign-in`. (The command works only until someone has signed in; after that, accounts are made in Admin → Staff.)
7. **Set up the business in Admin** ([ADMIN_QUICKSTART.md](ADMIN_QUICKSTART.md) explains each screen):
   - [ ] **Administration → Settings:** address, phone, time zone; the Zelle code for the customer screen.
   - [ ] **Sales tax:** every rate Confirmed, the Kitchen's and the Store's (change rates here, never with SQL).
   - [ ] **Location → Opening hours** and **Location → Ordering**, for each division. Card payment **off**.
   - [ ] **The Kitchen menu:** categories, options, products, each with a price, a category and a tax category. Keep your original photos: database backups do not include them.
   - [ ] **The Store:** switch Admin to the Store; products (Products → Import takes a spreadsheet), categories, stock counts. Only fixed packs sell online; loose weighed items sell at the till.
   - [ ] **Staff:** invite everyone; managers and admins set up the authenticator app; make a second admin, so one can reset the other after a lost phone.
   - [ ] **Kitchen settings** (Devices): who gets the missed-order email.
8. **Set up the shop's computers.** Nothing is installed on them: each one only opens a web page in Chrome or Edge.

   | Device | What it needs | Pair it |
   |---|---|---|
   | Kitchen display (one per screen) | A screen with a browser: a tablet, or a TV with a mini PC; landscape | Admin → Devices → Add device → **Kitchen display**. On the screen open `https://admin.makolamarketplace.com/kds/pair`, type the code (it works for 10 minutes), then tap **Tap to start** (chime on, screen kept awake) |
   | Store display | The same | The same, choosing **Store display**. It shows only the groceries to pack |
   | Each till | A computer or tablet. A USB barcode scanner set to send Enter after each code. The card machine stays a separate terminal | Add device → **POS till**, choose whether it opens on Order or Checkout. On the till open `https://pos.makolamarketplace.com/pair`, type the code; a cashier signs in |
   | Customer screen | A second monitor on the till, with the desktop set to "extend" | On the till: the menu under your initials → **Customer screen** (allow pop-ups), drag it to that monitor, fill the screen, then click once on the till so the scanner types there |

   On every one: the shop's Wi-Fi (or a cable), sleep turned off, and full screen or kiosk mode (Chrome `--kiosk`, or Guided Access on an iPad). Then turn on **Registered tills only** in Administration → Settings, so only these tills can sell.

   The shop server (the Linux mini PC in `infra/site`) is **not** part of the launch. It is still on trial; see Later switches.
9. **Till test:** sell one real dish and one grocery item. The dish shows on the Kitchen display, the grocery on the Store display; mark them ready and handed over; the sale is in Admin → Orders and Reports, with the right tax.

## 7. Before launch: go / no-go

Launch only when every box is ticked:

- [ ] CI green on the release commit.
- [ ] Staging works end to end: emails arrive in inboxes, not spam (Google shows DKIM on), the captcha check passed.
- [ ] The restore drill and the rollback rehearsal are done on staging.
- [ ] Sentry is set, with alerts to your phone.
- [ ] An uptime monitor: UptimeRobot (free) → one **keyword** monitor per host on `https://<host>/api/health` every 5 minutes, alerting when `"status":"ok"` is missing, plus one alerting when `"jobs":"late"` is present; alerts to your phone and email. [Details](LAUNCH_READINESS.md#2-uptime-monitor-q-38). Also the GitHub variables `MAKOLA_UPTIME_ROOTS` = `staging.makolamarketplace.com` and `MAKOLA_DNS_ROOT` = `makolamarketplace.com`.
- [ ] Every sales tax rate is Confirmed.
- [ ] The privacy notice and terms are approved by you and a lawyer, then published: in `apps/web/src/content/legal.ts`, `placeholder: false` and `updated` set to the approval date ([what they must cover](LAUNCH_READINESS.md#5-privacy-notice-and-terms-what-the-platform-collects)). A written procedure for deleting a customer's data on request.
- [ ] Every manager and admin has an authenticator app; there are two admins.
- [ ] You have placed, prepared, handed over and refunded orders yourself.
- [ ] The staff have rehearsed the [internet-outage fallback](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039), and it is printed at the counter.
- [ ] At the counter: displays, till and customer screen charged, on Wi-Fi, set never to sleep; the standalone card terminal; numbered paper pads.
- [ ] A named person is on call for launch week.

## 8. Launch [You]

**The day before: move the main site.** Checkout, order pages and tracking live on `makolamarketplace.com`, so ordering cannot open until it points at the new platform.

1. Cloudflare: set the TTL of the `@` and `www` records to 1 minute.
2. Vercel → Domains: add `makolamarketplace.com` (Production) and `www.makolamarketplace.com` (redirect to `makolamarketplace.com`). In Cloudflare, change `@` to the **A record** Vercel shows and `www` to its CNAME, both DNS only. Delete nothing else.
3. Check: `pnpm check:dns --expect-live` and `node scripts/check-uptime.mjs --root makolamarketplace.com` end with `ok`. The new main site loads, `www` redirects to it, and a test email to your Workspace address still arrives. Then the GitHub variables: `MAKOLA_DNS_EXPECT_LIVE` = `true`, `MAKOLA_UPTIME_ROOTS` = `makolamarketplace.com staging.makolamarketplace.com`.

   **To undo:** restore the two old records from the zone file you exported before adding DNS records, and remove `MAKOLA_DNS_EXPECT_LIVE`.

**Launch morning, before opening.** The Kitchen and the Store open together.

4. Vercel → Environment Variables → Production → `MAKOLA_LIVE_APPS` = `landing,kitchen,store,admin,pos` → deploy production.
5. `/api/health` on the main site, `kitchen.`, `store.`, `admin.` and `pos.` each shows `"status":"ok"` and `"jobs":"ok"`. Run `pnpm test:deployed` with `MAKOLA_E2E_ROOT` = `makolamarketplace.com` (as for staging): all pass.
6. Sign up as a test customer on `kitchen.`: the email arrives; `store.` shows you signed in; `admin.` and `pos.` ask for a staff sign-in.

**Prove it works:**

7. **Online:** from your phone, one real order with a dish and a grocery item. One order number; the dish only on the Kitchen display, the grocery only on the Store display. Mark the grocery ready first: no email yet. Mark the dish ready: one "ready" email. Take payment, hand over.
8. **Till:** a cashier rings up a real dish: Kitchen display → ready → completed. Then in **Checkout**, scan two groceries, take cash, check the change.
9. **Part refund:** in a second mixed order, cancel the grocery part. The dish carries on; only the grocery amount comes off.
10. Every order shows the right total and tax in Admin → Orders.

**Open:** Admin → Ordering shows **Taking online orders** for both divisions. Announce it.

**During the first service:** one manager watches Admin → Orders; display sound on.
- Too busy, or something is wrong: Admin → Location → Ordering → **Pause online ordering** (each division). The till keeps selling.
- Internet down at the shop: switch to [paper](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039). Nothing works offline; never promise it does.
- Site broken for everyone: pause ordering, then Vercel → Deployments → the last good one → **Instant Rollback**. Call the engineer.
- To close the customer sites entirely: `MAKOLA_LIVE_APPS` = `landing,admin,pos`, deploy production.

**Close:** every order Completed or Cancelled; the till's Unpaid list empty; cash and card totals match the till; a note in the launch log (orders, problems, what to change).

## 9. After launch

**First two weeks, daily:** Admin's job warnings, the Unpaid list, refund attempts in Finance, and Sentry. If something goes wrong: check `/api/health` and Sentry → pause ordering if it is unsafe → use the outage fallback if the platform is down → roll back if a release caused it → write a short note of what happened.

**Every release:**

```powershell
git switch staging
# ...commit the change...
git push origin staging          # CI, then staging deploys by itself; check it there
git switch main
git merge --ff-only staging
git push origin main             # CI only
```

Then Actions → Deploy → Run workflow → `main` → `deploy production`.

**Rolling back:**
- **The app:** Vercel → Deployments → the last good Production deployment → ⋯ → **Instant Rollback** (about a minute). After the fix is deployed, open the new deployment → ⋯ → **Promote to Production**.
- **The database** is never rolled back with the app. Every migration keeps the previous app working (CI checks it), so a problem is fixed with a new migration, the usual way. Restore a backup only for lost or damaged data: into a new project, never over production ([how](LAUNCH_READINESS.md#4-rollback-plan-g-8)).

**Backups:** Supabase Pro keeps a daily backup for seven days (Database → Backups). Not in it:
- the stored files (buckets `product-images`, `asset-files`, `stock-invoices`, `private-uploads`): copy them weekly ([how](LAUNCH_READINESS.md#3-backup-and-restore-drill-g-3));
- the payment job's Vault secrets, re-created by hand after a restore (the SQL under Card payment below).

Repeat the restore drill every quarter.

**Quarterly:** `pnpm check:dns`; remove DNS names that no longer point at anything you run; rotate the Vercel and Supabase tokens (make the new one, replace the GitHub secret, delete the old one).

## 10. Later switches

Each is off at launch.

**Card payment.** First on staging, with Stripe test keys:
1. In Stripe, add the webhook `https://kitchen.makolamarketplace.com/api/webhooks/stripe` with the events `payment_intent.*`, `charge.succeeded`, `charge.updated`, `charge.refund.updated`, `refund.*` and `charge.dispute.*`.
2. In Vercel: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` and `PAYMENTS_SWEEP_SECRET` (made with the same command as the order-email secrets). With live keys, also `MAKOLA_PAYMENTS_LIVE=true`.
3. In the SQL Editor:

   ```sql
   select vault.create_secret('https://kitchen.makolamarketplace.com/api/payments/sweep', 'payments_sweep_url');
   select vault.create_secret('<the PAYMENTS_SWEEP_SECRET value>', 'payments_sweep_secret');
   ```

4. Deploy. Admin → Administration → Settings → **Online payments** must name the right Stripe account and list nothing missing.
5. Test on staging: a paid order; an abandoned payment that expires and cancels; a full and a part refund; a failed refund that is retried and never paid twice; a late payment after a cancel, refunded automatically.
6. Then on production with live keys: turn on Admin → Location → Ordering → Card payment for both divisions. Place one small real order and refund it.

**Other switches:**

| Feature | To turn it on |
|---|---|
| **A dedicated email provider** | When a normal day passes about 1,000 emails: a provider with SMTP on port 465 (Resend, for example), then change the four `SMTP_*` values in GitHub and deploy |
| **Continue with Google** | Google OAuth credentials, `external.google.enabled` in both `remotes` blocks of `supabase/config.jsonc`, `MAKOLA_GOOGLE_SIGN_IN=true` in Vercel. It needs a small change to the Deploy workflow: ask for it |
| **Printing** | A later phase, after the printer hardware test |
| **The shop server** (a Linux mini PC that keeps the shop's own copy of the data) | On trial. After [its open items](KNOWN_ISSUES_AND_RISKS.md#8-audit-backlog-2026-12-26): install with [infra/site/README.md](../infra/site/README.md), register in Admin → Devices (the platform admin only) |
| **Fake guest orders** | Admin → Location → Ordering → guest checkout off |

## 11. If a deploy step fails

Fix the cause, then Actions → the failed run → **Re-run all jobs**.

| Failed step | Usual cause and fix |
|---|---|
| Check the environment is configured | A GitHub secret or variable is missing (it names it), or the refs are not recorded: see Connect the repository |
| Check the Supabase settings file | A malformed variable, usually `SMTP_FROM_ADDRESS` |
| Pending migrations / Apply migrations | Access token wrong or expired: make a new one (Accounts → Supabase). A login failure: add `STAGING_SUPABASE_DB_PASSWORD` or `PRODUCTION_SUPABASE_DB_PASSWORD`. A SQL error: stop and get it fixed; never edit the database by hand |
| Order emails | It names the part. "The SMTP server refused the sign-in": check `SMTP_USER` and `SMTP_PASS` |
| Auth settings and email templates | Supabase rejected a setting (the diff above it shows which). Re-run once; if it repeats, get it fixed |
| Build the app | "Invalid … configuration": a Vercel variable is missing or in the wrong environment (Accounts → Vercel) |
| Deploy | The Vercel token, team id or project id is wrong, or the `staging` environment does not exist |
| Smoke test | DNS or certificates not ready (see DNS), Vercel Authentication still on, `"server":"down"` (the secret key belongs to another project), or "Turnstile is off" (a Turnstile variable missing) |
| "CI has not passed for …" | CI for that commit is still running or failed: wait or fix, then start Deploy again |
