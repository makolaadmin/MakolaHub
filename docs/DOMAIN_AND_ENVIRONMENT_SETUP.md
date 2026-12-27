# Domain and environment setup

Values, settings and fixes to look up. The steps are in [DEPLOY.md](DEPLOY.md). Design: [routing](ARCHITECTURE.md#4-hostname-resolution-and-application-routing), [cookies and CORS](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security), [shop network](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#3-network), [shop server](SHOP_SERVER_SETUP.md).

## 1. Hosts

**Roots:** `makolamarketplace.com` (production; `www` redirects to it), `staging.makolamarketplace.com` and `localtest.me:3000` (local).

Each root serves five hosts: the root itself (brand site, accounts, checkout), `kitchen.` and `store.` for customers, `admin.` for staff and displays (`/kds`), and `pos.` for tills.

## 2. Routing

One Next.js deployment serves every host. `apps/web/src/proxy.ts` matches the host exactly and serves only that app's pages; an unknown host, or another app's path, is a 404. `/admin` on `kitchen.` or `store.` redirects to the `admin.` host. Build URLs with `getAppUrl()`, and never fetch your own hosts from server code. A one-off `*.vercel.app` preview picks its app at `/__preview/<app>`; test sign-in on staging instead.

## 3. Local development

Needs Node 24, pnpm 11 and Docker Desktop running.

```powershell
pnpm install
cp .env.example .env.local
pnpm db:start     # prints the URL and two keys: copy them into .env.local
pnpm dev          # restart it after editing .env.local
```

- Database UI: `http://127.0.0.1:55323`. Emails land in Mailpit: `http://127.0.0.1:55324`. Demo staff: [README](../README.md).
- `localtest.me` points at your own computer through public DNS. `localhost` redirects there, because browsers refuse the shared customer cookie on `localhost`.
- **Testing on a tablet** needs HTTPS: use a tunnel (such as Cloudflare Tunnel) on `*.dev.makolamarketplace.com`, set `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` to `dev.makolamarketplace.com` and `NEXT_PUBLIC_MAKOLA_URL_SCHEME` to `https`, and add its `/auth/confirm` URLs to `supabase/config.jsonc`.

## 4. Variables

### 4.1 Vercel

Project → Settings → Environment Variables. Enter each once for **staging** and once for **Production**; tick **Sensitive** on the two secret keys.

| Variable | staging | Production |
|---|---|---|
| `MAKOLA_APP_ENV`, `NEXT_PUBLIC_MAKOLA_APP_ENV` | `preview` | `production` |
| `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | `staging.makolamarketplace.com` | `makolamarketplace.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | staging project URL | production project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | its `sb_publishable_…` | its `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | its `sb_secret_…` | its `sb_secret_…` |
| `SUPABASE_PROJECT_REF` | staging ref | production ref |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | the widget's two keys | the same |
| `NEXT_PUBLIC_SENTRY_DSN` | the DSN | the same |
| `MAKOLA_LIVE_APPS` | leave unset: all open | unset: landing only (DEPLOY §5, §7) |

Optional: `MAKOLA_FINANCE_CODE_MINUTES` = `15` makes Finance ask for a fresh authenticator code. Leave every other name in `.env.example` unset. Redeploy after any change.

### 4.2 GitHub

Repository → Settings → Secrets and variables → Actions.

| Kind | Name | Value |
|---|---|---|
| Secret | `SUPABASE_ACCESS_TOKEN` | Supabase → Account preferences → Access Tokens |
| Secret | `VERCEL_TOKEN` | Vercel → Account Settings → Tokens, scope: the team |
| Secret | `SMTP_USER`, `SMTP_PASS` | The sending mailbox and its app password (§6) |
| Secret | `TURNSTILE_SECRET_KEY` | The same as in Vercel |
| Secret | `STAGING_NOTIFY_CRON_SECRET`, `PRODUCTION_NOTIFY_CRON_SECRET` | Two different random values (DEPLOY §2) |
| Variable | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Team ID and Project ID, each under its Settings |
| Variable | `SMTP_HOST`, `SMTP_FROM_ADDRESS` | `smtp.gmail.com`, `orders@makolamarketplace.com` |

Optional variables: `SMTP_FROM_NAME`, `NOTIFY_FROM_NAME`, `MAKOLA_UPTIME_ROOTS`, `MAKOLA_DNS_EXPECT_LIVE` (DEPLOY §7), and `MAKOLA_DNS_ROOT` = `makolamarketplace.com` for a daily DNS check.

## 5. Supabase and email

- **Never edit Auth settings in the dashboard.** They live in the `remotes` block of `supabase/config.jsonc`, and every deploy applies them. Redirect URLs are exact, and for customer hosts only.
- **Seeds:** `01_business.sql` is the business itself (outlets, hours, tax); without it no one can order. `02_catalogue.sql` is demo products, for staging. `03_dev_staff.sql` is local only: its password is public.
- **Email:** Supabase Auth sends account email and the `notify-outbox` function sends order email, through one mailbox on port 465 (Supabase blocks 25 and 587). Google allows it 2,000 messages a day.

## 6. Account settings

- **Supabase:** compute Micro. The ref is under Project Settings → General, the URL under Data API, the keys under API Keys.
- **Google Workspace:** (1) Admin console → Users → the sender → add the alternate address `orders`. (2) Their Gmail → Settings → Accounts → Send mail as → add it, "Treat as an alias" ticked. (3) With 2-Step Verification on, make an app password at myaccount.google.com/apppasswords; type it without spaces. (4) Admin console → Apps → Gmail → Authenticate email → generate a 2048-bit record, add it to DNS, then press **Start authentication**.
- **Turnstile:** mode Managed, pre-clearance No.
- **Vercel:** Framework Next.js, Root Directory `apps/web`, include files outside it, Node 24.x. Vercel Authentication **off**. Environment `staging` with no branch. Staging domains go to **staging**, the others to **Production**. Set a spend budget, with "Pause production deployments" off.

## 7. DNS

- Every app record is **DNS only** (grey cloud): Cloudflare's proxy breaks Vercel's certificates and the sign-in limits.
- The customer cookie reaches every subdomain, so point names only at services Makola controls, and delete a record when its service ends. Use another domain for marketing tools.
- No wildcard, and no record of any kind on `staff-login`: mail there could reset staff passwords.

## 8. Staging checks

In Supabase: Confirm email on; SMTP port 465; Captcha protection on (Turnstile); six redirect URLs; exposed schemas `public` and `api`; 14 cron jobs. Check production the same way. Then:

```powershell
pnpm exec playwright install chromium
$env:MAKOLA_E2E_ROOT="staging.makolamarketplace.com"; $env:MAKOLA_E2E_SCHEME="https"; pnpm test:deployed
node scripts/check-uptime.mjs --root staging.makolamarketplace.com --expect-turnstile
```

- [ ] Sign up on `kitchen.`: the email comes from `orders@`, and `store.` shows you signed in.
- [ ] Order a dish and a grocery item together: one email, each item only on its own display. Mark it ready: the "ready" email arrives.
- [ ] A till sale appears on the display. An invited staff member can sign in.
- [ ] Settings → Sales tax: prepared food 8.25%, Confirmed.

## 9. Shop devices

Each is a web page in Chrome or Edge: sleep off, full screen. Admin → Devices → **Add device** gives a 10-minute code.

| Device | Set up |
|---|---|
| Display | Open `admin.makolamarketplace.com/kds/pair`, type the code, tap **Tap to start** |
| Till | Open `pos.makolamarketplace.com/pair`, type the code, sign in. Scan a pack: it is added, or the till says it does not know the barcode |
| Customer screen | Extend the desktop. Till → your initials → **Customer screen**, drag it over, click once on the till |

The network needs only outbound port 443. Then turn on **Registered tills only** in Administration → Settings.

## 10. If something fails

After fixing a failed deploy: Actions → the failed run → **Re-run all jobs**.

| What you see | Fix |
|---|---|
| Deploy: environment check | Add the GitHub value it names, or record the project refs (DEPLOY §2) |
| Deploy: migrations | Renew the Supabase token. Login failure: add the secret `STAGING_SUPABASE_DB_PASSWORD` or `PRODUCTION_SUPABASE_DB_PASSWORD`. SQL error: stop and call the engineer |
| Deploy: emails; `"jobs":"late"` | Check `SMTP_USER` and `SMTP_PASS`, then the `notify-outbox` logs in Supabase |
| Deploy: build | Fix the Vercel variable it names (§4.1) |
| Deploy: smoke test | DNS or certificate not ready, Vercel Authentication on, or a Turnstile key missing |
| `"server":"down"` | `SUPABASE_SECRET_KEY` is wrong or another project's |
| "Opening soon" | The app is not in `MAKOLA_LIVE_APPS` |
| Certificate pending | `pnpm check:dns`; grey cloud; any CAA record must allow `letsencrypt.org` |
| "Not a robot" errors for all | The two Turnstile keys in Vercel are from different widgets |
| Staff sign-in refused | After five wrong tries, wait 15 minutes. Forgotten password: reset it in Admin → Staff |
| Lost authenticator | Another admin: Staff → the person → Access → **Reset two-step sign-in**. The only admin: Supabase → Authentication → Users → remove the MFA factor |
| "Redirect URL not allowed" | Add the exact URL to `supabase/config.jsonc` (§5), then deploy; locally, restart the database |
| Local: nothing loads | Add to `C:\Windows\System32\drivers\etc\hosts`: `127.0.0.1 localtest.me kitchen.localtest.me store.localtest.me admin.localtest.me pos.localtest.me` |
| Local: landing on every host | The root domain in `.env.local` needs its port: `localtest.me:3000` |
| Local: `pnpm db:start` fails | Start Docker; free ports 55320 to 55329 |

## 11. Later switches

**Card payment**, on staging with Stripe test keys first (use the staging host there):

1. Stripe: add the webhook `https://kitchen.makolamarketplace.com/api/webhooks/stripe` with `payment_intent.*`, `charge.succeeded`, `charge.updated`, `charge.refund.updated`, `refund.*`, `charge.dispute.*`.
2. Vercel: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENTS_SWEEP_SECRET` (random, as in DEPLOY §2); with live keys also `MAKOLA_PAYMENTS_LIVE=true`.
3. Supabase SQL Editor, then deploy:

   ```sql
   select vault.create_secret('https://kitchen.makolamarketplace.com/api/payments/sweep', 'payments_sweep_url');
   select vault.create_secret('<PAYMENTS_SWEEP_SECRET>', 'payments_sweep_secret');
   ```

4. Settings → **Online payments** must list nothing missing. On staging, test a paid order, an abandoned one, full and part refunds, a failed refund, and a payment that lands after a cancel.
5. In production, turn on Location → Ordering → Card payment for both divisions. Place and refund one small real order.

**Email provider**, at about 1,000 emails a day: one with port 465 (such as Resend); change the four `SMTP_*` values and deploy. **Google sign-in** needs a small workflow change first. **Printing** and the **shop server** come later.
