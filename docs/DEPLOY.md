# Deploy and set up Makola

Follow it top to bottom. **[You]** marks a step that needs your accounts or DNS. Commands run in PowerShell in the repository folder. Keep the values you collect in a password manager; secrets go only into the dashboards named here, never into a file or a chat. The values, settings and fixes are in [Domain and environment setup](DOMAIN_AND_ENVIRONMENT_SETUP.md).

## 1. Accounts [You]

Where each value is and which settings to choose: [the account details](DOMAIN_AND_ENVIRONMENT_SETUP.md#6-account-settings).

- **Supabase** (Pro): two projects, `makola-platform-prod` and `makola-platform-staging`, in East US (North Virginia). Note each one's ref, URL, publishable key and secret key, and make an access token.
- **Google Workspace email:** an `orders@` alias on the sending mailbox, "Send mail as" for it, an app password, and a DKIM record.
- **Cloudflare Turnstile:** one widget for `makolamarketplace.com`; note both keys.
- **Sentry:** a Next.js project; note the DSN; alerts to your phone.
- **Vercel** (Pro): the project `makola-platform`, a `staging` environment, [the variables](DOMAIN_AND_ENVIRONMENT_SETUP.md#41-vercel) for staging and Production, and the nine app domains (not the root or `www` yet).
- **GitHub:** Settings → Actions → allow all actions.

## 2. Connect the repository

1. Record the Supabase project refs and commit:

   ```powershell
   node scripts/set-project-refs.mjs --staging <staging-ref> --production <production-ref>
   pnpm test
   git commit -am "Record the Supabase project refs"
   ```

2. **[You]** GitHub → Settings → Secrets and variables → Actions: add [the 7 secrets and 4 variables](DOMAIN_AND_ENVIRONMENT_SETUP.md#42-github). Make each of the two `*_NOTIFY_CRON_SECRET` values with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
3. **[You]** Put the work on `main`, then wait for CI to go green (30 to 45 minutes):

   ```powershell
   git switch main
   git merge --ff-only predeploy-hardening
   git push origin main
   ```

## 3. DNS [You]

In Cloudflare, **export the zone first**: it is your way back. Then add CNAME records for `kitchen`, `store`, `admin`, `pos`, `staging`, `kitchen.staging`, `store.staging`, `admin.staging` and `pos.staging`, pointing at the target Vercel shows, all **DNS only** (grey cloud), and Google's `google._domainkey` TXT record. Change the one SPF record to `v=spf1 include:_spf.google.com include:_spf.myjoyhosting.com ~all`. Touch nothing else, and never add a `staff-login`, wildcard or AAAA record. `pnpm check:dns` must end with `ok`.

## 4. Staging

1. `git switch -c staging`, then `git push -u origin staging`. CI runs, then staging deploys by itself. [If a step fails](DOMAIN_AND_ENVIRONMENT_SETUP.md#10-if-something-fails).
2. Supabase (staging) → SQL Editor: run `supabase/seed/01_business.sql`, then `02_catalogue.sql`. Never `03_dev_staff.sql`.
3. Create your admin, then sign in at `admin.staging.makolamarketplace.com` and set up the authenticator app:

   ```powershell
   node scripts/create-first-admin.mjs --url https://<staging-ref>.supabase.co --root staging.makolamarketplace.com --username <you> --name "<Your Name>"
   ```

4. Do [the staging checks](DOMAIN_AND_ENVIRONMENT_SETUP.md#8-staging-checks): the Supabase settings, then sign up, order a dish and a grocery item together, pair a display and a till, invite a staff member.
5. Rehearse the [restore](LAUNCH_READINESS.md#3-backup-and-restore-drill-g-3) and the [rollback](LAUNCH_READINESS.md#4-rollback-plan-g-8) here.

## 5. Production (customers still see the old site)

1. **[You]** Actions → Deploy → Run workflow → `main` → type `deploy production`. The app hosts then show "opening soon"; `makolamarketplace.com` is still your old site.
2. Supabase (production) → SQL Editor: run `01_business.sql` **only**.
3. Vercel → Production variables: `MAKOLA_LIVE_APPS` = `landing,admin,pos`. Deploy production again.
4. Create your admin with the same command (`--url https://<production-ref>.supabase.co --root makolamarketplace.com`). Sign in at `admin.makolamarketplace.com`.
5. In Admin ([quick start](ADMIN_QUICKSTART.md)): address, phone and Zelle code; every tax rate Confirmed; opening hours and ordering for each division, with card payment off; the Kitchen menu; the Store catalogue (Products → Import); staff, with two admins; who gets the missed-order email.
6. Set up [the shop's computers](DOMAIN_AND_ENVIRONMENT_SETUP.md#9-shop-devices): pair the Kitchen and Store displays and each till, then turn on **Registered tills only**. The shop server is not part of the launch.
7. At the till, sell one real dish and one grocery item: each shows on its own display, with the right tax in Orders.

## 6. Go / no-go

Launch only when every box is ticked:

- [ ] CI green; staging works end to end; emails reach the inbox (Google shows DKIM on).
- [ ] Restore and rollback rehearsed on staging.
- [ ] Sentry alerts and an [uptime monitor](LAUNCH_READINESS.md#2-uptime-monitor-q-38) reach your phone.
- [ ] Every tax rate Confirmed.
- [ ] Privacy notice and terms approved by you and a lawyer, then published.
- [ ] Every manager and admin has an authenticator app; there are two admins.
- [ ] You have placed, prepared, handed over and refunded orders yourself.
- [ ] Staff have rehearsed the [outage fallback](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039). It is printed at the counter, with paper pads and the standalone card terminal.
- [ ] Someone is on call for launch week.

## 7. Launch day [You]

**The day before, move the main site** (checkout lives there):

1. Cloudflare: set the TTL of `@` and `www` to 1 minute. Vercel → Domains: add `makolamarketplace.com`, and `www` redirecting to it. Cloudflare: point `@` at the A record and `www` at the CNAME Vercel shows, DNS only.
2. `pnpm check:dns --expect-live` must end with `ok`. GitHub variables: `MAKOLA_DNS_EXPECT_LIVE` = `true` and `MAKOLA_UPTIME_ROOTS` = `makolamarketplace.com staging.makolamarketplace.com`. To undo: put back the two old records from your export.

**Launch morning:**

3. Vercel → Production: `MAKOLA_LIVE_APPS` = `landing,kitchen,store,admin,pos`. Deploy production. Each host's `/api/health` says `"status":"ok"`.
4. From your phone, order a dish and a grocery item: one email, each part on its own display, one "ready" email when both are ready. Ring up a till order too. Check the totals and tax in Orders.
5. Admin → Ordering shows **Taking online orders** for both divisions. Announce it.

**If something goes wrong:**
- Too busy: Admin → Ordering → **Pause online ordering**. The till keeps selling.
- Internet down at the shop: switch to paper.
- Site broken: pause ordering, then Vercel → Deployments → the last good one → **Instant Rollback**, and call the engineer.

## 8. After launch

- **Daily for two weeks:** Admin's job warnings, the Unpaid list, refunds in Finance, Sentry.
- **Every release:** commit on `staging` and push; check the change on staging. Then `git switch main`, `git merge --ff-only staging`, `git push origin main`, and run Deploy for production.
- **Backups:** Supabase keeps 7 days. Copy the stored files weekly, and repeat the restore drill every quarter ([how](LAUNCH_READINESS.md#3-backup-and-restore-drill-g-3)).
- **Every quarter:** `pnpm check:dns`; delete DNS names you no longer use; replace the Vercel and Supabase tokens.
- **Later:** card payment, Google sign-in, a dedicated email provider, printing, the shop server ([how to turn each on](DOMAIN_AND_ENVIRONMENT_SETUP.md#11-later-switches)).
