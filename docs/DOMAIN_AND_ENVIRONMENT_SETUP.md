# Domain and Environment Setup

> Status: **updated 2026-12-22 by the pre-deployment audit.** Sections 1 to 6 and 8 to 11 describe how the platform is set up. **Section 7 is the deployment guide**: one numbered path from "no accounts" to "live and checked".
>
> Nothing in section 7 has been run against the hosted accounts yet, because they do not exist yet. Every command was checked against the installed tools (Supabase CLI 3.7.0, Vercel CLI 69.6.0), and everything that can be tested without the accounts was tested locally (§7.14 lists what was not).
>
> Development runs on **`localtest.me`** (§3.8). Every development URL below uses it.
>
> Related: [ARCHITECTURE.md §4 Hostname resolution](ARCHITECTURE.md#4-hostname-resolution-and-application-routing), [SECURITY_AND_PERMISSIONS.md §7 Sessions, cookies and CORS](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), [LAUNCH_READINESS.md](LAUNCH_READINESS.md), [DECISIONS.md](DECISIONS.md) ADR-003, ADR-010, ADR-040, ADR-042, ADR-048.

---

## 1. Application and domain map

| App id | Purpose | Production | Local development | At the Kitchen launch |
|---|---|---|---|---|
| `landing` | Public brand site and the Makola account pages | `https://makolamarketplace.com` | `http://localtest.me:3000` | Live |
| `kitchen` | Kitchen online ordering for **customers only** | `https://kitchen.makolamarketplace.com` | `http://kitchen.localtest.me:3000` | Live |
| `store` | Store online shopping for **customers only** | `https://store.makolamarketplace.com` | `http://store.localtest.me:3000` | Built (M5.2); **holding page** in production until M5.7 |
| `admin` | Staff back office. Tills and Kitchen displays are managed at `/devices`; a display screen itself opens `/kds` (pairing at `/kds/pair`) | `https://admin.makolamarketplace.com` | `http://admin.localtest.me:3000` | Live |
| `pos` | The till (Kitchen and Store products). A till is paired at `/pair` | `https://pos.makolamarketplace.com` | `http://pos.localtest.me:3000` | Live |

`www.makolamarketplace.com` permanently redirects (308) to `https://makolamarketplace.com`.

All five hosts are served by **one Next.js deployment** (`apps/web`). The incoming hostname selects the application. See ADR-003 for why this is one deployment.

**Audiences never share a host.**
- The main site, `kitchen.` and `store.` serve customers and accept only the shared customer session. The main site holds the Makola account pages (ADR-051).
- `admin.` and `pos.` serve staff and accept only staff sessions (ADR-040, ADR-042).
- The Kitchen dashboard is therefore at `https://admin.makolamarketplace.com/kitchen`, not on `kitchen.`.

The **Local Bridge** (`apps/bridge`, proposed in ADR-029) is not a web host. It is a Windows service at each location that connects out to Supabase. See §9.

---

## 2. How hostname routing works

1. Every request passes through `apps/web/src/proxy.ts` (Next.js 16 renamed `middleware.ts` to `proxy.ts`; it runs on the Node.js runtime).
2. The proxy calls `resolveApp(hostHeader)` from `@makola/config`. The resolver:
   - lower-cases the host, strips a trailing dot, and splits off the port;
   - compares it with the **allowlist built from the app registry and `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN`** (never with patterns supplied by the request);
   - returns `{ app: "kitchen", env: "development" }` or `null`.
3. Known host: the path is rewritten under **that app's own route tree**, by prefixing the app id: `kitchen.localtest.me:3000/menu` → `/kitchen/menu`, `admin.localtest.me:3000/kitchen/orders` → `/admin/kitchen/orders`. The browser URL does not change.
4. Unknown host: `404` with no app content. In production, an unknown host never falls back to the landing page.
5. A path is only ever resolved inside the host's own tree. A path that names another app (`/kitchen` on the landing host, `/pos` on `kitchen.`) is just a path in this app's tree, where no such page exists, so it returns `404`: one host can never serve another app's pages. The back office's own sections are ordinary paths in the admin tree, so `admin.localtest.me:3000/kitchen` works.
6. A request for `/admin` or `/admin/*` on `kitchen.` or `store.` gets a **308 redirect** to `getAppUrl("admin", "/kitchen")` or `getAppUrl("admin", "/store")`. Old bookmarks keep working, and no staff page is ever served on a customer host.
7. API routes live in one tree (`src/app/api`) and are not rewritten. The proxy still sets `x-makola-app` on them, so platform-wide endpoints (`/api/webhooks/*`, `/api/health`) answer on every known host, and audience endpoints check the app themselves (`getCurrentApp()`).
   Static files bypass the proxy entirely: `/_next/static/*`, `/_next/image`, `/media/*` (files in `apps/web/public/media/`) and `/favicon.ico`. Public files therefore live under `public/media/`, never under a folder named after an app.
8. Audience endpoints exist only on their own hosts:
   - `/api/me` (account-panel state) on the main site, `kitchen.` and `store.`;
   - `/api/session/realtime-token` on `admin.` and `pos.`.

9. **Preview hosts.** Staging is the only shared test site (§7.8). For a one-off Vercel deployment on a `*.vercel.app` URL, which has no subdomains, the resolver accepts an `mk_preview_app` cookie set by visiting `/__preview/kitchen` (or `store`, `admin`, `pos`, `landing`), only when `MAKOLA_APP_ENV=preview` **and** the host ends in `.vercel.app`. This path never runs in production (a unit test asserts it). Every app then shares one origin, so customer and staff separation cannot be tested there; use staging for that.

The host header is trusted only because the platform (Vercel in production, the Next.js dev server locally) only delivers requests for domains configured on the deployment. `X-Forwarded-Host` is **ignored** unless `MAKOLA_TRUST_FORWARDED_HOST=true`, which is set only behind a reverse proxy you control.

---

## 3. Local development

### 3.1 Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 24 LTS (verified on 24.7.0) | `node --version` |
| pnpm | 11.x (verified on 11.29.1) | `pnpm --version` |
| Docker Desktop | running (verified on 29.10.2) | `docker --version` |
| Supabase CLI | installed as a dev dependency, run via `pnpm supabase …` | `pnpm supabase --version` |
| A Chromium-based browser or Firefox | current | — |

### 3.2 No hosts-file edits are needed

Development runs on **`localtest.me`** (§3.8). It and all its subdomains resolve to `127.0.0.1` through public DNS, so browsers, `curl` and Node.js all reach `kitchen.localtest.me:3000` with no configuration (verified on Windows 11, 2026-12-20). It needs a working internet connection for DNS; offline, or behind a router that blocks "DNS rebinding", add the hosts entries in §10.

The table below is the earlier `*.localhost` check (2026-12-19). `*.localhost` still routes (the host resolver accepts any root domain), but customer sign-in cannot work on it, because browsers do not share a `Domain=localhost` cookie (§3.8). `*.localhost` is reserved for loopback (RFC 6761):

| Client | Resolves `kitchen.localhost`? | Notes |
|---|---|---|
| Chrome, Edge, Firefox | **Yes**, internally | Normal browsing works with no configuration |
| `curl` | **Yes** (curl resolves `*.localhost` itself) | `curl http://kitchen.localhost:3000/` works |
| Windows OS resolver (`ping`) | **No** | `ping kitchen.localhost` fails; expected and harmless |
| Node.js `dns.lookup` / `fetch` | **No** (`ENOTFOUND`) | Server code must never fetch its own subdomain URLs (see §3.6) |
| Safari (macOS) | Verify per machine | If it fails, use Chrome/Firefox or add the hosts entries in §10 |

`apps/web/next.config.ts` sets `allowedDevOrigins` to the configured root domain and its subdomains (`localtest.me`, `*.localtest.me` in development), derived from `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN`, so a tunnel or LAN root (§3.7) needs only the environment variable.

### 3.3 First-time setup

Environment files live at the **repository root** (`.env.local`, never committed). `apps/web/next.config.ts` loads them with `@next/env`, so every workspace shares one set. Restart `pnpm dev` after editing one: the dev server only watches env files inside `apps/web`.

```bash
cd makolaRev
pnpm install
cp .env.example .env.local          # then fill in the values printed by the next command
pnpm db:start                       # supabase start: Postgres, Auth, Storage, Studio, Mailpit in Docker
pnpm db:reset                       # applies supabase/migrations/* and supabase/seed/*.sql
pnpm db:test                        # pgTAP tests in supabase/tests/database
pnpm db:types                       # regenerates packages/database/src/types.gen.ts (--check in CI)
pnpm db:snapshot                    # refreshes supabase/snapshot/schema.sql after a migration (--check in CI)
```

`pnpm db:start` prints the local API URL and keys (`pnpm db:status` prints them again). Copy them into `.env.local`:

The local stack uses ports **55320–55329** (API 55321, database 55322, Studio 55323, Mailpit 55324), 1000 above the Supabase defaults, so it can run beside another local Supabase project. The project id is `makola-rev`, so its containers are named `supabase_*_makola-rev`.

| Printed value | Variable |
|---|---|
| API URL (`http://127.0.0.1:55321`) | `NEXT_PUBLIC_SUPABASE_URL` |
| Publishable key (`sb_publishable_…`) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Secret key (`sb_secret_…`) | `SUPABASE_SECRET_KEY` |

### 3.4 Start the development environment

```bash
pnpm dev                            # next dev on port 3000, all five hosts
```

| Open | You get |
|---|---|
| http://localtest.me:3000 | Landing page |
| http://kitchen.localtest.me:3000 | Kitchen storefront (customers); sign-up and sign-in at `/sign-in` |
| http://store.localtest.me:3000 | Store: groceries (M5.2) |
| http://admin.localtest.me:3000 | Staff sign-in, then the back office (`/kitchen` for the Kitchen dashboard). Demo staff: README |
| http://admin.localtest.me:3000/kds | KDS display pairing screen; screens are set up at `/devices` |
| http://pos.localtest.me:3000 | POS staff sign-in |
| http://127.0.0.1:55323 | Supabase Studio (local database UI) |
| http://127.0.0.1:55324 | Mailpit (captures every local auth email) |

`pnpm dev` checks the environment first (`@makola/config` validation) and exits with a list of missing or malformed variables instead of starting half-configured.

### 3.5 Verifying hostname routing (acceptance test for M1.2)

```bash
pnpm test:hosts                     # Playwright: visits all five hosts, checks the right app answered
# or by hand:
curl -s http://localtest.me:3000/api/health          # {"app":"landing",...}
curl -s http://kitchen.localtest.me:3000/api/health  # {"app":"kitchen",...}
curl -s http://admin.localtest.me:3000/api/health    # {"app":"admin",...}
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://kitchen.localtest.me:3000/admin  # 308 to admin.localtest.me:3000/kitchen
curl -s -o /dev/null -w "%{http_code}\n" http://localtest.me:3000/kitchen     # 404: /kitchen is not a landing page
curl -s -o /dev/null -w "%{http_code}\n" -H "Host: evil.example" http://127.0.0.1:3000/  # 404: unknown host
```

E2E tests use the real subdomain URLs (`*.localtest.me`).

### 3.6 Rules for code that builds URLs

- Use `getAppUrl("kitchen")` / `getAppUrl("kitchen", "/orders/123")` from `@makola/config`. Never write `localhost`, `localtest.me` or `makolamarketplace.com` in application code. A lint rule (`no-restricted-syntax` on these string literals outside `packages/config`) enforces this.
- Server code calls services and the database directly. It never makes HTTP requests to its own subdomains: it would be a wasted round trip, and Node cannot resolve `*.localhost` at all.
- Auth redirect targets (`redirectTo`, `emailRedirectTo`) are built from `getAppUrl(currentApp, "/auth/confirm")`. The current app comes from the resolved host, never from a query parameter.

### 3.7 Optional: LAN devices (tablets for POS/KDS testing)

Tablets resolve `*.localtest.me` to themselves (`127.0.0.1`), not to your computer. Two options:

1. **Recommended:** a tunnel with a wildcard hostname, for example a Cloudflare Tunnel on `*.dev.makolamarketplace.com`. To set it up:
   - set `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=dev.makolamarketplace.com` and `NEXT_PUBLIC_MAKOLA_URL_SCHEME=https`;
   - add the customer `/auth/confirm` URLs to the local Supabase redirect list.

   **KDS tablets need this option.** The KDS uses the Screen Wake Lock API and `Secure` device cookies, and both require HTTPS on any host other than `localhost`.
2. A wildcard DNS name that points at a LAN IP, such as `kitchen.192-168-1-20.sslip.io`. Set `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=192-168-1-20.sslip.io:3000` and start with `pnpm dev --hostname 0.0.0.0`. It is HTTP only, so secure cookies, Wake Lock and camera access will not work. Use it for layout checks only.

### 3.8 Development root domain: `localtest.me` (R-30)

The customer session cookie `mk-cust` is set on the parent domain (§6): the root domain without its port.

**`http://localhost:3000` still works (ADR-049).** In development only, the proxy redirects `localhost` and `<app>.localhost` (307) to the same path on the configured root, e.g. `http://kitchen.localhost:3000/menu/jollof-rice` → `http://kitchen.localtest.me:3000/menu/jollof-rice` (`devHostRedirect` in `@makola/config`). It never runs in preview or production, or when the root itself is `localhost`.

**Result (M1.8, 2026-12-20).** With the root `localhost:3000`, Chrome refused the `Domain=localhost` cookie: the `Set-Cookie` header arrived, but the cookie was never stored, so no customer could stay signed in. Development therefore uses **`localtest.me`**, as planned for this case:

| Setting | Value |
|---|---|
| Root domain | `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=localtest.me:3000` (`.env.example`, CI) |
| URLs | `http://localtest.me:3000`, `http://kitchen.localtest.me:3000`, `http://admin.localtest.me:3000`, … |
| Customer cookie domain | `localtest.me` (derived automatically) |
| Dev server | `allowedDevOrigins` derived from the root domain (§3.2) |
| Supabase | `site_url` and the `*.localtest.me` customer `/auth/confirm` URLs (§5.2) |
| Demo staff login addresses | `<id>@staff-login.localtest.me` (never receive email) |

`pnpm test:auth-cookies` checks it in Chrome, Edge and Firefox: sign up on `kitchen.`, open `store.` and stay signed in, `admin.` and `pos.` receive no customer session, staff cookies stay host-only, and no session cookie is readable from `document.cookie`. All three pass on `localtest.me`.

`localtest.me` resolves through public DNS: it needs an internet connection, and some routers block it as "DNS rebinding". In that case add the names to the hosts file (§10). Production does not depend on any of this: there the cookie domain is `makolamarketplace.com`.

Plain `http://localtest.me` is not a secure context, so browsers do not send `Sec-Fetch-*` headers there. Server checks that rely on them must also work without them (the realtime-token route requires its own request header; SECURITY §7.2).

### 3.9 Local Bridge and KDS in development

No hardware is needed. The details are in [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §12.2](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#122-local-development).

| Command | What it does |
|---|---|
| `pnpm bridge:dev` | Runs the bridge (Phase 3b, after ADR-029 is approved) against local Supabase with the mock printer. Tickets are written as text and HTML to `.bridge-out/` |
| `pnpm bridge:dev pair <code>` | Pairs the development bridge using a code created at `admin.localtest.me:3000` → Devices |
| `pnpm bridge:printer-emulator` | A local TCP 9100 server that captures ESC/POS bytes and can simulate paper-out, offline and slow printing |

The development bridge uses only `NEXT_PUBLIC_SUPABASE_URL`, the publishable key and its own paired device token. It never reads `SUPABASE_SECRET_KEY`.

---

## 4. Environment variables and secrets

Every app variable is declared once, with a schema, in `packages/config/src/env.ts` (the Supabase keys in `packages/database/src/env.ts`). Server-only variables are read only by modules that start with `import "server-only"`. **Nothing secret ever has the `NEXT_PUBLIC_` prefix.**

This section is the one list of every value the platform needs: its name, where it goes, what staging and production hold, and where the value comes from. Section 7 tells you when to enter each one.

### 4.1 The app: Vercel → project → Settings → Environment Variables

Locally the same names live in `.env.local` at the repository root (§3.3). In Vercel, enter each value twice: once for the environment **Production** and once for the custom environment **staging** (§7.5).

| Variable | Staging | Production | Required | Where the value comes from |
|---|---|---|---|---|
| `MAKOLA_APP_ENV` | `preview` | `production` | Yes | Typed as shown |
| `NEXT_PUBLIC_MAKOLA_APP_ENV` | `preview` | `production` | Yes | The same value as `MAKOLA_APP_ENV` |
| `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | `staging.makolamarketplace.com` | `makolamarketplace.com` | Yes | Typed as shown. No `https://`, no port |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<staging-ref>.supabase.co` | `https://<production-ref>.supabase.co` | Yes | Supabase → the project → Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | starts with `sb_publishable_` | starts with `sb_publishable_` | Yes | Supabase → the project → Project Settings → API Keys → Publishable key |
| `SUPABASE_SECRET_KEY` | starts with `sb_secret_` | starts with `sb_secret_` | Yes. Tick **Sensitive** | Supabase → the project → Project Settings → API Keys → Secret keys. It bypasses every access rule: it goes in Vercel and nowhere else |
| `SUPABASE_PROJECT_REF` | the staging ref | the production ref | Yes in production; set it on staging too | The 20 letters in the project URL |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | the widget's Site key | the same value | Yes | Cloudflare → Turnstile → the widget (§7.4 step 12). It is public |
| `TURNSTILE_SECRET_KEY` | the widget's Secret key | the same value | Yes. Tick **Sensitive** | The same widget. The same value is also a GitHub secret (§4.2) |
| `MAKOLA_LIVE_APPS` | leave unset (every app is served) | **the launch switch** (§7.9 to §7.11): unset = landing only; then `landing,admin,pos`; at launch `landing,kitchen,admin,pos` | No | Typed as shown. Comma-separated app ids, or `all`. An app that is not listed shows its holding page and its APIs answer 404, except `/api/health` |
| `NEXT_PUBLIC_SENTRY_DSN` | optional | optional | No | Sentry → the project → Client Keys (DSN). Unset: no error reporting and no Sentry code is loaded |
| `MAKOLA_FINANCE_CODE_MINUTES` | optional | optional, for example `15` | No | The owner's choice (ADR-121). A whole number of minutes: Finance, and Reports with it, then ask for an authenticator code entered within that time. Unset or `0`: no lock. Anything else (`15m`, `abc`) stops the server at startup (MAK-047). Redeploy after changing it |

Leave these **unset** at the Kitchen launch. Each one turns on something that is not part of the launch:

| Variable | What it would turn on | When |
|---|---|---|
| `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENTS_SWEEP_SECRET`, `MAKOLA_PAYMENTS_LIVE` | Card payment at checkout (ADR-074). A build with only some of them set is refused | §7.13 |
| `MAKOLA_GOOGLE_SIGN_IN` | The "Continue with Google" button (ADR-055). It also needs Google credentials in Supabase Auth | §7.13 |
| `NEXT_PUBLIC_MAKOLA_URL_SCHEME` | Nothing useful: it defaults to `https` outside development | Never on Vercel |
| `MAKOLA_TRUST_FORWARDED_HOST` | Trusting the `X-Forwarded-Host` header. Vercel does not need it | Never on Vercel |
| `MAKOLA_BUILD_SHA` | The commit shown by `/api/health`. The `Deploy` workflow sets it during the build | Never by hand |

### 4.2 The pipeline: GitHub → repository → Settings → Secrets and variables → Actions

These are **repository** secrets and variables (the tabs "Secrets" and "Variables"), not environment ones: GitHub environments are not used, so this works on every GitHub plan.

| Name | Kind | Used for | Required | Where the value comes from |
|---|---|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Secret | Both | Yes | Supabase → your avatar → Account preferences → Access Tokens → Generate new token |
| `VERCEL_TOKEN` | Secret | Both | Yes | Vercel → your avatar → Account Settings → Tokens → Create, scope: your team |
| `VERCEL_ORG_ID` | Variable | Both | Yes | Vercel → team → Settings → General → Team ID (starts with `team_`) |
| `VERCEL_PROJECT_ID` | Variable | Both | Yes | Vercel → project → Settings → General → Project ID (starts with `prj_`) |
| `SMTP_HOST` | Variable | Both | Yes | The SMTP server: `smtp.gmail.com` for Google Workspace (§7.4) |
| `SMTP_USER` | Secret | Both | Yes | The full address of the Google Workspace mailbox that sends, for example `someone@makolamarketplace.com` |
| `SMTP_PASS` | Secret | Both | Yes | That mailbox's **app password** (16 letters, typed without spaces). Never the person's own password |
| `TURNSTILE_SECRET_KEY` | Secret | Both | Yes | The Turnstile widget's Secret key (§7.4 step 12): the same value as in Vercel. The pipeline gives it to Supabase Auth for CAPTCHA protection |
| `SMTP_FROM_ADDRESS` | Variable | Both | Yes | The address customers see: `orders@makolamarketplace.com`, an alias of that mailbox (§7.4 step 10) |
| `STAGING_NOTIFY_CRON_SECRET` | Secret | Staging | Yes | You make it up: 43 random characters (the command is in §7.6) |
| `PRODUCTION_NOTIFY_CRON_SECRET` | Secret | Production | Yes | The same command, run again: a different value |
| `STAGING_SUPABASE_DB_PASSWORD`, `PRODUCTION_SUPABASE_DB_PASSWORD` | Secret | One each | No | The database password you chose when creating each project. Without it the CLI signs in with the access token; set it only if the "Apply migrations" step reports a login failure |
| `SMTP_FROM_NAME` | Variable | Both | No (default `Makola`) | The sender name on sign-up and password emails |
| `NOTIFY_FROM_NAME` | Variable | Both | No (default `Makola Kitchen`) | The sender name on order emails |
| `MAKOLA_UPTIME_ROOTS` | Variable | Monitoring | No | Root domains the `Uptime` workflow checks, separated by spaces (§7.12) |
| `MAKOLA_DNS_ROOT` | Variable | Monitoring | No | `makolamarketplace.com`: turns on the daily DNS check |
| `MAKOLA_DNS_EXPECT_LIVE` | Variable | Monitoring and the production smoke test | No | `true` **only after** the root domain and `www` point at Vercel (§7.11) |

The Supabase project refs and the two root domains are **not** GitHub settings: the pipeline reads them from the repository (`supabase/config.jsonc` and `packages/config/src/deployments.ts`), where `node scripts/set-project-refs.mjs` writes them (§7.6).

### 4.3 Set by the pipeline itself

Nobody types these. They are listed so you know they exist and where to look.

| Where | Names | Set by |
|---|---|---|
| Supabase → Edge Functions → Secrets | `NOTIFY_CRON_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `MAIN_SITE_URL` | `scripts/deploy-notifications.mjs`, on every deployment, from the GitHub values above |
| Supabase → Database → Vault | `notify_outbox_url`, `notify_outbox_secret` | The same script. The every-minute database job reads them to call the order-email function |
| Supabase → Authentication (URLs, email confirmation, rate limits, SMTP, CAPTCHA protection, templates) and Data API (exposed schemas `public`, `api`) | the `remotes` block of `supabase/config.jsonc` | `supabase config push` in the `Deploy` workflow |

**No device secret.** Device tokens (Kitchen displays, tills and, later, the Local Bridge) are random 256-bit values. Only their SHA-256 hash is stored in the database, and Postgres checks them (`private.require_device`, ADR-027). Nothing on the web server signs or verifies device tokens, so there is no key to leak.

**Local Bridge configuration** is not part of the web app's environment. Each installed bridge holds only:
- the environment's Supabase URL and publishable key, built into the signed installer for that release channel;
- `config.json` (environment, log level, status port; no secrets);
- after pairing, the device token in `token.dat`, protected with Windows DPAPI and file ACLs.

See [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §11](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#11-installation-and-configuration).

### 4.4 Files

| File | Committed | Contents |
|---|---|---|
| `.env.example` | yes | Every app variable, documented, with placeholders only |
| `.env.local` | **never** | Local development values (local Supabase keys) |
| `supabase/functions/.env` | **never** | Local values for the order-email function (`supabase/functions/.env.example` is the template) |
| `.vercel/` | **never** | Written by the Vercel CLI; `vercel pull` puts an environment's secrets in it |

### 4.5 What happens when a value is missing or wrong

| Missing or wrong | What happens |
|---|---|
| `MAKOLA_APP_ENV`, the root domain, a production build on another root, `http` in production, an unknown app in `MAKOLA_LIVE_APPS` | The build fails with "Invalid Makola environment configuration" and a list. Nothing is deployed |
| `SUPABASE_PROJECT_REF` in production, or a URL for another project | The build fails. Once the refs are recorded in the repository, production refuses any other project and every other environment refuses the production one |
| The Supabase URL, the publishable key or the secret key, on staging or production | The build fails with "Invalid Supabase configuration" (missing, or a key of the wrong kind) |
| A well-formed secret key that belongs to another project | The build passes; `/api/health` then answers 503 with `"server":"down"`, and the `Deploy` workflow's smoke test fails |
| Half of the Stripe keys, or test keys with `MAKOLA_PAYMENTS_LIVE=true` | The build fails |
| A GitHub secret or variable from §4.2 | The `Deploy` workflow stops at "Check the environment is configured" and names it. Nothing has been changed yet |
| The SMTP password, or a provider that does not accept port 465 | The `Deploy` workflow stops at "Order emails" with the SMTP server's own message. Migrations have been applied; the app has not been deployed |
| The two Turnstile variables in Vercel | The app still works and Supabase Auth still refuses direct calls, but customers get no robot check. The `Deploy` workflow's smoke test fails with "Turnstile is off" |
| A Turnstile secret in Vercel that does not belong to the widget's site key | Customer sign-in, sign-up, password reset and guest checkout answer "We could not check that you are not a robot". Staff sign-in is not affected |

`pnpm check:secrets` (part of `pnpm check`, run by CI) fails if a credential is committed, if a `NEXT_PUBLIC_*` name contains `SECRET`, `SERVICE` or `PRIVATE`, or if code outside `packages/database/src/admin.ts` reads the secret key.

---

## 5. Supabase configuration

### 5.1 Projects

| Environment | Supabase project | Notes |
|---|---|---|
| Local | Docker stack from `pnpm db:start` | Reset freely. Seeded with the business rows, the demo catalogue and the demo staff |
| Staging | **New** project `makola-platform-staging` | Seeded once with `01_business.sql` and `02_catalogue.sql` (§7.8). **Never** `03_dev_staff.sql`: its password is public. Its first admin is made with `scripts/create-first-admin.mjs` |
| Production | **New** project `makola-platform-prod` | Never shared with the reference app's existing project. On the Pro plan: the free plan pauses a project after a week without activity and keeps no backups. It receives `01_business.sql` only, once, by hand (§7.10) |

The reference application's Supabase projects (including its production project) are **not** used by this platform. See [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md) Q-01 about whether any data must be imported.

**What a new project needs before anyone can order.** Migrations create the roles, permissions, tax categories, storage buckets and scheduled jobs. They create no business. Until `supabase/seed/01_business.sql` is loaded there is no location, no outlet, no opening hours (so everything is closed), no tax rate (so every order is refused with "no tax rate") and no stock location, and an admin has no outlet to manage. That file is the whole business; the demo catalogue is separate (`02_catalogue.sql`).

### 5.2 Auth settings

Local settings are the top level of `supabase/config.jsonc` (Supabase CLI 3 uses JSONC instead of `config.toml`): the site URL `http://localtest.me:3000` and the customer `/auth/confirm` and `/auth/callback` URLs on `localtest.me`, `kitchen.localtest.me` and `store.localtest.me`.

**The hosted settings live in the same file**, in the `remotes` block (`staging` and `production`). The `Deploy` workflow applies the block whose `project_id` matches, with `supabase config diff` and then `supabase config push` (ADR-048). The dashboard is not edited by hand.

| Setting | Staging | Production |
|---|---|---|
| Site URL | `https://staging.makolamarketplace.com` | `https://makolamarketplace.com` |
| Redirect URLs | `/auth/confirm` and `/auth/callback` on the root, `kitchen.` and `store.` hosts of that environment: six exact URLs, no wildcards | the same six on the production hosts |
| Confirm email | **On** (FR-C-40). It also protects guest order history: a guest's orders join an account only after the address is confirmed (R-56) | **On** |
| Minimum password length | 8 | 8 |
| Email | Custom SMTP (§5.4); 100 auth emails an hour for the whole project; at most one a minute to the same address | the same |
| CAPTCHA protection | **On**, provider Turnstile, with the widget's secret (ADR-081). Supabase Auth then refuses a password sign-in, sign-up or reset that arrives with only the publishable key. The app makes those calls with the server key, which passes, so its own limits and its Turnstile check cannot be skipped by calling Supabase directly | the same |
| Rate limits per IP | sign-in and sign-up 300, token refresh 3,000, verifications 300, per five minutes: requests reach Supabase from the app servers, so the limit is shared (R-38) | the same |
| Continue with Google | Off | Off |
| Data API exposed schemas | `public`, `api` | `public`, `api` |

The two `project_id` values are placeholders (`stagingprojectrefxxx`, `productionprojectref`) until the projects exist. `node scripts/set-project-refs.mjs` writes the real refs there and in `DEPLOYMENTS` (§7.6); a unit test fails if the two files disagree, and the `Deploy` workflow refuses to run while a placeholder remains.

Only the **customer** sites appear in the redirect list (ADR-040):
- **Staff accounts receive no auth emails.** Their login address is synthetic and non-deliverable, and an admin resets passwords in the back office. So `admin.` and `pos.` need no redirect URL.
- Fewer allowed redirect targets means fewer places an attacker can send an auth link.

**Staff login domain.** `staff-login.makolamarketplace.com` exists only inside login addresses such as `{staff_member_id}@staff-login.makolamarketplace.com`. It must have **no DNS records**: no MX, A or CNAME. If it could receive mail, a password-reset email could be requested for a staff account.

### 5.3 Email links

Email templates (`supabase/templates/*.html`) use the token-hash flow so a link opens on the app that requested it:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm your email</a>
```

`RedirectTo` is always `getAppUrl(<current customer app>, "/auth/confirm")`. The `/auth/confirm` route on the main site, `kitchen.` and `store.`:
- verifies the token on the server (`verifyOtp`);
- sets the shared customer cookie `mk-cust`;
- redirects to a **same-host** path from the `next` parameter, which must be a relative path (absolute URLs, `//host` and paths that normalise to one are rejected).

### 5.4 Sending email (staging and production)

The platform sends two kinds of email, through **one SMTP account** (Q-39):

| Kind | Sent by | Examples |
|---|---|---|
| Account email | Supabase Auth | Confirm your account, reset your password |
| Order email | The Edge Function `notify-outbox`, called every minute by a database job | Order confirmation, order ready, the missed-order alert to managers |

Rules for the provider and the settings:
- **It must accept SMTP on port 465** (TLS from the first byte). Supabase Edge Functions cannot open ports 25 and 587, and both senders use the same port, which is written in the `remotes` block.
- **The launch uses the business's Google Workspace** (owner decision, 2026-12-22): server `smtp.gmail.com`, port 465, signed in as one Workspace mailbox with an **app password**. No new account and no new sending domain.
- Google's limit is **2,000 messages a day for that mailbox**, counted together with the mail the person sends by hand. An order sends one or two emails, so this is far above the launch volume. When a normal day passes about 1,000 emails, move to a provider made for it that offers port 465 (Resend does; Postmark does not; both checked 2026-12-22): only the four `SMTP_*` values change. Google's relay service (`smtp-relay.gmail.com`) is not usable here: it identifies the sender by a fixed IP address, which Supabase does not have.
- Gmail keeps the From address only if it is the mailbox's own address or one of its "Send mail as" addresses; otherwise it replaces it with the mailbox's own address. Step 10 of §7.4 sets up `orders@makolamarketplace.com` as such an address.
- The host, user, password and From address are GitHub secrets and variables (§4.2). The `Deploy` workflow gives them to Supabase Auth (`supabase config push`) and to the function (`supabase secrets set`), and then asks the function to sign in to the SMTP server. A wrong password stops the deployment with the server's message.
- Supabase's built-in mailer (two messages an hour, team addresses only) is never used.

**The domain's SPF record must list Google before launch.** Found 2026-12-20: the SPF record is `v=spf1 include:_spf.myjoyhosting.com ~all`. It does not list Google, although MX points to Google Workspace, and DMARC is `p=none`. Order emails now leave from Google under this domain, so without the fix many of them would land in spam. §7.4 step 11 adds Google to SPF and turns on DKIM signing.

---


## 6. Authentication across subdomains (summary)

The full design and threat analysis is in [SECURITY_AND_PERMISSIONS.md §7](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security). In short:

- **One Supabase Auth project with two kinds of session** (ADR-040, owner decision 2026-12-19; supersedes ADR-004).

| | Customers | Staff and admins |
|---|---|---|
| Sites | `kitchen.`, `store.` | `admin.`, `pos.` |
| Sign-in | Email and password (or magic link), **one sign-in for both sites** | Username and password (ADR-013); TOTP MFA for privileged roles |
| Cookie | `mk-cust`, `Domain=.makolamarketplace.com` (dev: see §3.8), `HttpOnly`, `SameSite=Lax`, `Secure` outside development | `mk-staff`, **host-only** (no `Domain`), `HttpOnly`, `SameSite=Lax`, `Secure` outside development. One per staff host, joined into one **session family** per sign-in, so staff sign in once (ADR-047) |
| Account | A customer auth user | **One** staff auth user per employee, valid in every authorized staff application (ADR-047). A person who is both a customer and an employee has a customer account and a staff account |
| Moving between sites | Automatic (shared cookie) | A **handoff**: a single-use secret in a POST body from one staff host to the other; never a URL token. Each host keeps its own session |
| Lifetime | Supabase refresh-token rotation | Capped at 12 hours by the database (`staff_session_is_fresh()`) |

- Both cookies are set and refreshed by `@supabase/ssr` in the proxy, on authenticated route trees only. Public menu pages stay cacheable and read the account-panel state from `/api/me`.
- No session token is ever placed in a URL, `localStorage` or a non-HttpOnly cookie. Staff pages that need Realtime fetch a short-lived access token from `/api/session/realtime-token`.
- **Rejection checks:**
  - The customer cookie is sent to `admin.` and `pos.` too, because it is a parent-domain cookie. The staff hosts **ignore** it: they read only `mk-staff`.
  - A staff session is rejected on customer sites, and a customer session is rejected by staff RPCs (`app_metadata.account_type` must be `staff`).
- **Paired KDS displays and POS terminals** carry an `HttpOnly` device cookie `mk-device` (`SameSite=Strict`, path `/kds`). It identifies the device, not a person (ADR-027).

---

## 7. Deployment guide: from no accounts to live and checked

Follow the steps in order. Each step says where to click or what to type in PowerShell, which value to use, how to tell it worked, and what to do if it did not.

**How to read it**
- **[You]** marks a step only the owner can do: it needs your accounts, your payment details, DNS access or a secret. Everything else is done in the repository and can be done by whoever helps you.
- Commands are for **PowerShell**, run in the repository folder (`makolaRev`).
- `<staging-ref>` and `<production-ref>` are the two Supabase project refs you record in §7.3.
- Never paste a real secret into a file in the repository, a chat or an email. Secrets go only into the dashboards named here.

**What is deployed, and how**
- **Hosting:** Vercel serves the app (one project, five hostnames). Supabase holds the database, sign-in, product photos, the order-email function and the scheduled jobs. Cloudflare holds DNS only.
- **Two environments:** staging (`*.staging.makolamarketplace.com`) and production (`makolamarketplace.com`), each with its own Supabase project. Everything goes to staging first.
- **Deploys come from GitHub Actions**, never from your PC and never from Vercel's Git integration (ADR-048):
  - A push to the `staging` branch runs **CI**; when CI is green, the **Deploy** workflow deploys staging by itself.
  - A push to `main` runs **CI** only. **Production is deployed when you start it by hand**: Actions → Deploy → Run workflow → branch `main` → type `deploy production`. It deploys the commit `main` points at, and refuses unless CI passed for that exact commit.
- **Order of a deployment:** database migrations → order emails (function, its secrets, the Vault) → Supabase auth settings → the app → a smoke test. If a step fails, the later ones do not run.
- **The launch switch** is the Vercel variable `MAKOLA_LIVE_APPS` on production. Until you change it, production serves only the landing page and every other host shows a holding page.

**The path**

| Part | Steps | What you have at the end |
|---|---|---|
| §7.1 to §7.5 | Tools, GitHub, Supabase, email, Vercel | The accounts, with every value written down |
| §7.6 | Repository and GitHub settings | CI green on `main` |
| §7.7 | Cloudflare: staging and app records | Certificates for the staging hosts |
| §7.8 | Staging | A working copy of everything, tested |
| §7.9 | Production, behind the launch switch | Production deployed; customers still see the old site |
| §7.10 | Production set-up | Your business, menu, staff, displays and till |
| §7.11 | Launch | Kitchen ordering live; then the root domain moves |
| §7.12 | Monitoring, backups, rollback | You know when it breaks and how to go back |

Keep one private note (a password manager entry is ideal) with the values you collect. The steps call it **your note**.

### 7.1 Tools on your PC

1. Open PowerShell in the repository folder and check the tools:

   ```powershell
   node --version    # v24 or later
   pnpm --version    # 11 or later
   git --version
   pnpm install
   ```

   **Worked if:** `pnpm install` ends without an error. **If not:** install Node.js 24 LTS from nodejs.org, then `npm install --global pnpm@11`, and run it again.

### 7.2 GitHub **[You]**

2. Open the repository on GitHub → **Settings → Actions → General**. Under "Actions permissions" choose **Allow all actions and reusable workflows**. Save.

   **Worked if:** the **Actions** tab lists the workflows CI, Deploy and Uptime.

3. Know your allowance. A private repository on the Free plan has about 2,000 Actions minutes a month (3,000 on Pro). One release uses about 100 (CI on `staging`, the staging deploy, CI on `main`, the production deploy), and the `Uptime` workflow about 400 a month. If the allowance runs out, CI and deployments stop until the next month: **Settings → Billing and plans** shows the usage.

   No GitHub environments, required reviewers or paid plan are needed: production is protected by the manual start (GitHub's "required reviewers" exist on private repositories only with an Enterprise plan).

### 7.3 Supabase **[You]**

4. Go to supabase.com and sign up. Create an **organization** named `Makola` on the **Pro** plan.

   Why Pro: a Free project is paused after a week without activity and has no backups. Two projects on the smallest compute cost about $35 a month in one Pro organization (the plan's $10 compute credit covers one).

5. Create the **production** project: **New project** → name `makola-platform-prod` → **Generate a password** and save it in your note → region **East US (North Virginia)** (`us-east-1`) → compute size Micro → Create.

   The region matters: the app's server functions run in Vercel's Washington, D.C. region (`iad1`, set in `apps/web/vercel.json`), next to that Supabase region.

6. Create the **staging** project the same way: name `makola-platform-staging`, its own generated password, the same region.

7. For **each** project, copy four values into your note:

   | Value | Where | Looks like |
   |---|---|---|
   | Project ref | Project Settings → General → Project ID | 20 lower-case letters |
   | Project URL | Project Settings → Data API | `https://<ref>.supabase.co` |
   | Publishable key | Project Settings → API Keys | `sb_publishable_…` |
   | Secret key | Project Settings → API Keys → Secret keys (create one named `vercel` if the list is empty) | `sb_secret_…` |

   **Do not** switch off "Legacy API keys" on that page: the order-email function uses the service key the platform gives it.

8. Create the pipeline's token: your avatar → **Account preferences → Access Tokens → Generate new token**, name `github-deploy`. Copy it into your note as `SUPABASE_ACCESS_TOKEN`. It is shown once.

9. Leave everything else in the Supabase dashboard alone: sign-in settings, URLs, SMTP, CAPTCHA protection, exposed schemas, the function and its secrets are all set by the `Deploy` workflow.

   **Worked if:** your note holds two refs, two URLs, two publishable keys, two secret keys, two database passwords and one access token.

### 7.4 Email and Turnstile **[You]**

10. Prepare the mailbox that sends. Email goes out through your Google Workspace (§5.4), signed in as one existing mailbox, with `orders@makolamarketplace.com` as the address customers see.

    1. **Add the address.** [admin.google.com](https://admin.google.com) → Directory → Users → the person whose mailbox will send → **User information → Alternate email addresses (email alias)** → add `orders` → Save. An alias costs nothing; replies to it arrive in that mailbox.
    2. **Let the mailbox send as it.** Signed in to Gmail as that person: the gear → **See all settings → Accounts → Send mail as → Add another email address**. Name `Makola Kitchen`, address `orders@makolamarketplace.com`, leave "Treat as an alias" ticked → Add.
    3. **Make an app password.** The mailbox needs 2-Step Verification (myaccount.google.com → Security). Then open [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) as that person → name `Makola` → Create. Copy the 16 letters into your note **without the spaces**.

    | For | Value |
    |---|---|
    | `SMTP_HOST` | `smtp.gmail.com` |
    | `SMTP_USER` | the mailbox's own full address (not the alias) |
    | `SMTP_PASS` | the app password |
    | `SMTP_FROM_ADDRESS` | `orders@makolamarketplace.com` |

    **Worked if:** Gmail's "Send mail as" list shows `orders@makolamarketplace.com`, and you have the 16 letters. **If not:** no "App passwords" page means 2-Step Verification is off for that mailbox, or the Workspace admin has turned off "Allow users to turn on 2-Step Verification" (admin.google.com → Security → Authentication → 2-step verification). If step 2 is skipped, emails still arrive, but from the mailbox's own address.

    An app password signs in to that mailbox's mail. Keep it only in the GitHub secret; if it is ever exposed, delete it on the same page and make a new one. Changing the person's Google password also deletes it.

11. Make the domain's mail pass the checks that keep it out of spam. Both are needed, because order emails now come from Google under `makolamarketplace.com`.

    1. **DKIM.** admin.google.com → Apps → Google Workspace → Gmail → **Authenticate email** → domain `makolamarketplace.com` → **Generate new record** (2048-bit). It shows a TXT record named `google._domainkey`. Leave the page open: you add the record in §7.7, then come back and press **Start authentication**.
    2. **SPF.** In §7.7 you change the one existing SPF record so that it lists Google as well as the current host.

12. Create the Turnstile widget (the "are you a robot" check, ADR-081). Cloudflare dashboard → **Turnstile** → **Add widget**: name `Makola`; hostname `makolamarketplace.com`; widget mode **Managed**; pre-clearance **No** → Create. Copy the **Site key** and the **Secret key** into your note.

    One widget serves staging and production: every host is under the domain. The Site key and the Secret key go into Vercel (step 18); the Secret key is also a GitHub secret (step 24), which the pipeline gives to Supabase Auth.

    **Worked if:** the widget is listed with the hostname. Turnstile is free on Cloudflare's Free plan (up to 20 widgets, 10 hostnames each; checked 2026-12-22).


### 7.5 Vercel **[You]**

13. Go to vercel.com and sign up. Create a **team** on the **Pro** plan. (The Hobby plan is for non-commercial use only and cannot have a custom environment.)

14. Create the project from PowerShell. It is **not** connected to GitHub: the `Deploy` workflow uploads each build.

    ```powershell
    npx vercel@69.6.0 login
    npx vercel@69.6.0 project create makola-platform
    ```

    If it asks for a scope, choose the team. **Worked if:** the project `makola-platform` appears in the Vercel dashboard.

15. Project → **Settings → Build and Deployment**:

    | Setting | Value |
    |---|---|
    | Framework Preset | Next.js |
    | Root Directory | `apps/web` |
    | Include files outside the root directory in the Build Step | Enabled |
    | Node.js Version | 24.x |
    | Build, Output and Install commands | leave the defaults (`apps/web/vercel.json` sets the install command and the function region) |

16. Project → **Settings → Deployment Protection → Vercel Authentication**: **Disabled**. Otherwise every staging page asks for a Vercel login and the smoke test fails with 401. Staging is not open to search engines (every staging response carries `X-Robots-Tag: noindex`) and its staff pages still need a staff sign-in.

17. Project → **Settings → Environments → Create Environment**: name **`staging`** (exactly, lower case). Do not attach a Git branch.

18. Project → **Settings → Environment Variables**. Add each row of §4.1 **twice**: once with the environment **Production**, once with the environment **staging**.

    | Variable | For `staging` | For `Production` |
    |---|---|---|
    | `MAKOLA_APP_ENV` | `preview` | `production` |
    | `NEXT_PUBLIC_MAKOLA_APP_ENV` | `preview` | `production` |
    | `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | `staging.makolamarketplace.com` | `makolamarketplace.com` |
    | `NEXT_PUBLIC_SUPABASE_URL` | the staging Project URL | the production Project URL |
    | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the staging publishable key | the production publishable key |
    | `SUPABASE_SECRET_KEY` (tick **Sensitive**) | the staging secret key | the production secret key |
    | `SUPABASE_PROJECT_REF` | `<staging-ref>` | `<production-ref>` |
    | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | the Site key of step 12 | the same |
    | `TURNSTILE_SECRET_KEY` (tick **Sensitive**) | the Secret key of step 12 | the same |

    Do **not** add `MAKOLA_LIVE_APPS` yet, and none of the "leave unset" variables of §4.1.

    **Worked if:** the list shows 18 entries, nine for each environment. Mixing up the two columns is the mistake to avoid: the build refuses a production deployment that names the staging project, and the reverse, once §7.6 step 23 is done.

19. Project → **Settings → Domains**. Add these five, and for each choose the environment **staging**:

    `staging.makolamarketplace.com`, `kitchen.staging.makolamarketplace.com`, `store.staging.makolamarketplace.com`, `admin.staging.makolamarketplace.com`, `pos.staging.makolamarketplace.com`

    Then add these four, environment **Production**:

    `kitchen.makolamarketplace.com`, `store.makolamarketplace.com`, `admin.makolamarketplace.com`, `pos.makolamarketplace.com`

    Do **not** add `makolamarketplace.com` or `www` yet: they serve your current site and move last (§7.11).

    Each domain shows "Invalid Configuration" and the DNS record Vercel wants. That is expected until §7.7. **Copy the CNAME value Vercel shows** (it is specific to your project, for example `d1d4fc829fe7bc7c.vercel-dns-017.com`) into your note.

20. Copy three more values into your note:

    | Value | Where |
    |---|---|
    | `VERCEL_ORG_ID` | Team → Settings → General → Team ID |
    | `VERCEL_PROJECT_ID` | Project → Settings → General → Project ID |
    | `VERCEL_TOKEN` | Your avatar → Account Settings → Tokens → Create Token, scope: the team, no expiry or one year |

21. Team → **Settings → Billing → Spend Management**: set a budget you are comfortable with (for example $50) and leave "Pause production deployments" **off**, so a traffic spike sends you an email and does not take the site down. Vercel notifies at 50%, 75% and 100%.

### 7.6 Repository and GitHub settings

22. **[You]** Make the two order-email secrets. Run this **twice** and keep both outputs in your note, one as `STAGING_NOTIFY_CRON_SECRET` and one as `PRODUCTION_NOTIFY_CRON_SECRET`:

    ```powershell
    node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
    ```

23. Record the two project refs in the repository:

    ```powershell
    node scripts/set-project-refs.mjs --staging <staging-ref> --production <production-ref>
    pnpm test
    ```

    It writes the refs into `supabase/config.jsonc` (so the auth settings go to the right project) and `packages/config/src/deployments.ts` (so each environment refuses the other's project). Refs are identifiers, not secrets.

    **Worked if:** it prints both refs and `pnpm test` passes. **If not:** it says what is wrong with the value; a ref is exactly 20 lower-case letters.

24. **[You]** GitHub → the repository → **Settings → Secrets and variables → Actions**. Add every "Yes" row of §4.2.

    Tab **Secrets** → New repository secret:

    `SUPABASE_ACCESS_TOKEN`, `VERCEL_TOKEN`, `SMTP_USER`, `SMTP_PASS`, `TURNSTILE_SECRET_KEY`, `STAGING_NOTIFY_CRON_SECRET`, `PRODUCTION_NOTIFY_CRON_SECRET`

    Tab **Variables** → New repository variable:

    `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `SMTP_HOST`, `SMTP_FROM_ADDRESS`

    **Worked if:** seven secrets and four variables are listed. A name typed wrongly is found by the first deployment, which names the missing one.

25. **[You]** Commit and push to `main`. The new workflows must be on `main` before anything else: GitHub runs the `Deploy` workflow only from the default branch's copy.

    ```powershell
    git add -A
    git status          # read the list: no .env file, no .vercel folder
    git commit -m "Pre-deployment audit: pipeline, first admin, hardening"
    git push origin main
    ```

    A push to `main` runs CI and deploys nothing.

    **Worked if:** GitHub → Actions → **CI** shows a green run for this commit (about 30 to 45 minutes; both jobs, "Checks, build and end-to-end tests" and "Database migrations and pgTAP"). **If not:** open the failed job and read the first red step. Download the `playwright-results` artifact for a failed end-to-end test. Nothing can be deployed until CI is green: fix, commit and push again. This is the first time these tests run on GitHub's Linux machines, so a test that passes on your PC may need a fix here; do not skip it.

### 7.7 Cloudflare: staging, app hosts and email **[You]**

26. Cloudflare → `makolamarketplace.com` → **DNS → Records → Import and Export → Export**. Keep the file: it is your way back from any DNS mistake.

27. Add the records. **Every record is "DNS only" (grey cloud), never "Proxied".** Vercel recommends connecting visitors directly, a proxied record gets in the way of Vercel's certificates, and behind Cloudflare's proxy every visitor would share Cloudflare's addresses, which breaks the sign-in limits.

    | Type | Name | Target | Proxy |
    |---|---|---|---|
    | CNAME | `staging` | the CNAME value from step 19 | DNS only |
    | CNAME | `kitchen.staging` | the same | DNS only |
    | CNAME | `store.staging` | the same | DNS only |
    | CNAME | `admin.staging` | the same | DNS only |
    | CNAME | `pos.staging` | the same | DNS only |
    | CNAME | `kitchen` | the same | DNS only |
    | CNAME | `store` | the same | DNS only |
    | CNAME | `admin` | the same | DNS only |
    | CNAME | `pos` | the same | DNS only |
    | TXT | `google._domainkey` | the long value Google shows in step 11 | DNS only |

    Use the value Vercel shows for **your** project. Older guides say `cname.vercel-dns.com`; Vercel now gives each project its own target, and a copied value can leave a domain on "Invalid Configuration".

    Then **edit one existing record**: the TXT record on `@` that starts with `v=spf1`. Change its content to `v=spf1 include:_spf.google.com include:_spf.myjoyhosting.com ~all`. There must be exactly one SPF record on the domain, so edit it; do not add a second one. Then go back to the Google page of step 11 and press **Start authentication**.

    **Do not touch anything else:** the existing `@` and `www` records (your current site), the MX records (Google Workspace), the other TXT records (Google verification) and `_dmarc`. **Never create** any record named `staff-login` (§5.2), a wildcard (`*`) record, or an AAAA record for these names.

28. Check it:

    ```powershell
    pnpm check:dns
    ```

    **Worked if:** it ends with `check:dns: ok`, Vercel → Domains shows "Valid Configuration" on all nine domains within a few minutes, and Google's "Authenticate email" page shows "Authenticating email with DKIM" (it can take up to 48 hours; staging emails work meanwhile, though some may land in spam). **If not:** a record still proxied (orange cloud) is the usual cause; "certificate pending" for more than an hour usually means a CAA record that does not allow `letsencrypt.org`.

**The zone today** (public DNS, checked 2026-12-20 with `pnpm check:dns`): nameservers at Cloudflare; `@` and `www` proxied (orange cloud) to the current live site, a PHP site on Plesk hosting; MX at Google Workspace, plus one hosting-provider MX at priority 30; two `google-site-verification` TXT records and the SPF record (§5.4); `_dmarc` at `p=none`; no records for `kitchen`, `store`, `admin`, `pos`, `staging` or `staff-login`; no wildcard and no CAA. So everything in step 27 is an addition: nothing that exists is changed until §7.11.

**Certificates.** Vercel issues and renews a Let's Encrypt certificate for each domain once its record resolves, and redirects HTTP to HTTPS. Production sends `Strict-Transport-Security: max-age=63072000`. Add `includeSubDomains; preload` only after every `*.makolamarketplace.com` name, including any email or marketing one, is confirmed HTTPS-only (R-12).

**Subdomain hygiene.** The customer session cookie is sent to every `*.makolamarketplace.com` host (ADR-040), so whoever controls a subdomain could receive it:
- every DNS name under the domain points only at infrastructure Makola controls;
- marketing pages, email tracking links and other third-party tools use a different domain;
- a CNAME is removed in the same change that retires the service it points to;
- no wildcard record: each app is added by name, so a mistyped subdomain gets no certificate and no response;
- `staff-login` has no records at all (§5.2).

`pnpm check:dns` checks the automatable part from public DNS: no wildcard, nothing on `staff-login`, a CAA record (if any) allowing Let's Encrypt, MX still present, and each app host pointing at Vercel and not proxied.

### 7.8 Staging

29. Create the `staging` branch from `main` and push it:

    ```powershell
    git switch -c staging
    git push -u origin staging
    ```

    CI runs for `staging`; when it is green, **Deploy** starts by itself ("Deploy staging").

    **Worked if:** Actions → Deploy shows a green run, about 10 minutes after CI. Its last step, "Smoke test", opens the five staging hosts and checks that each serves the commit just deployed. **If a step fails:**

    | Failed step | Meaning | Do |
    |---|---|---|
    | Check the environment is configured | A GitHub secret or variable is missing (it names it), or the refs are not recorded | Step 24 or step 23, then re-run the workflow |
    | Check the Supabase settings file | A value the auth settings read is malformed, usually `SMTP_FROM_ADDRESS` | Correct the variable, re-run |
    | Pending migrations / Apply migrations | The access token is wrong or expired, or a migration failed on the hosted database | "Access token" errors: step 8. A login failure: add `STAGING_SUPABASE_DB_PASSWORD` (§4.2). A SQL error: stop and get it fixed; do not edit the database by hand |
    | Order emails | It says which part: secrets, the function, the Vault, or "the SMTP server refused the sign-in" with the server's message | A refused sign-in: check `SMTP_USER`, `SMTP_PASS` and that the sending domain is verified (step 28). Re-run |
    | Auth settings and email templates | Supabase rejected a setting; the diff printed just above shows what was being changed | Read the message; re-run once. If it repeats, stop and get it fixed |
    | Build the app | "Invalid Makola environment configuration" or "Invalid Supabase configuration": a Vercel variable of step 18 is missing or in the wrong environment | Correct it in Vercel, re-run |
    | Deploy | The Vercel token, team id or project id is wrong, or the `staging` environment does not exist | Steps 17 and 20 |
    | Smoke test | The hosts do not answer as expected: DNS or certificates not ready (step 28), Vercel Authentication still on (step 16), or `"server":"down"` (the secret key in Vercel belongs to another project) | Fix, then re-run |

    To re-run: Actions → the failed Deploy run → **Re-run all jobs**. Every step is safe to repeat.

30. Check Supabase received its settings. In the **staging** project:

    | Where | Must show |
    |---|---|
    | Authentication → Sign In / Providers → Email | "Confirm email" **on** |
    | Authentication → Emails → SMTP Settings | Custom SMTP enabled, host `smtp.gmail.com`, port 465 |
    | Authentication → Attack Protection | "Enable Captcha protection" **on**, provider Turnstile |
    | Authentication → URL Configuration | Site URL `https://staging.makolamarketplace.com` and six redirect URLs |
    | Project Settings → Data API | Exposed schemas: `public`, `api` and nothing else |
    | Edge Functions | `notify-outbox` |
    | Integrations → Cron | 13 jobs |
    | Realtime → Settings | "Allow public access" **on** (the default; Kitchen displays and tills listen on unguessable public channels) |

    If "Confirm email" is off, the SMTP settings are empty or Captcha protection is off, stop: the push of the auth settings did not apply. Re-run the Deploy workflow and read the "Auth settings" step. If only Captcha protection stays off after a re-run, turn it on by hand on that page (provider Turnstile, the Secret key of step 12) and tell the developer: the app works either way, but with it off the sign-in limits can be bypassed.

    Then prove that Supabase refuses a sign-in that does not come from the app. With the staging Project URL and publishable key:

    ```powershell
    curl.exe -s -X POST "https://<staging-ref>.supabase.co/auth/v1/token?grant_type=password" -H "apikey: <staging-publishable-key>" -H "content-type: application/json" -d '{\"email\":\"nobody@example.com\",\"password\":\"x\"}'
    ```

    **Worked if:** the answer contains `captcha_failed`. An answer of `invalid_credentials` means Captcha protection is off.

31. Load the staging data, once. Supabase → the **staging** project → **SQL Editor** → New query. Open `supabase/seed/01_business.sql` in your editor, copy all of it, paste, **Run**. Then the same with `supabase/seed/02_catalogue.sql` (the demo menu).

    **Worked if:** both say "Success. No rows returned", and `https://kitchen.staging.makolamarketplace.com` shows the demo dishes (without photos: the demo photos are only loaded locally). Running a file twice fails on its first row and changes nothing. **Never run `03_dev_staff.sql` on a hosted project.**

32. Create the staging admin:

    ```powershell
    node scripts/create-first-admin.mjs --url https://<staging-ref>.supabase.co --root staging.makolamarketplace.com --username <your-username> --name "<Your Name>"
    ```

    It asks for the **staging secret key** (typing is hidden; it is not stored). It prints a temporary password **once**.

    **Worked if:** it prints "The first admin is ready." **If not:** "the key was refused" means the key of another project; "the project is not ready" means the migrations have not been applied (step 29).

33. Sign in at `https://admin.staging.makolamarketplace.com/sign-in` with that username and temporary password. You are asked to **choose your own password**, then to **set up the authenticator app** (scan the QR code with Google Authenticator, Microsoft Authenticator or 1Password and type the six digits). Keep the authenticator: every later sign-in asks for a code.

34. Test staging the way a customer and the staff will use it. Use a private browser window for the customer part, so a production sign-in never mixes with staging (both use cookies on `makolamarketplace.com`).

    | Check | How | Must happen |
    |---|---|---|
    | Hosts and headers | `pnpm exec playwright install chromium` once, then `$env:MAKOLA_E2E_ROOT="staging.makolamarketplace.com"; $env:MAKOLA_E2E_SCHEME="https"; pnpm test:deployed; Remove-Item Env:MAKOLA_E2E_ROOT, Env:MAKOLA_E2E_SCHEME` | Every test passes |
    | Health | `node scripts/check-uptime.mjs --root staging.makolamarketplace.com --expect-turnstile` | Five lines starting `ok` |
    | Customer account | On `kitchen.staging…` choose Sign up, with a real address of yours | No robot puzzle appears for a normal visitor (the check runs unseen). A confirmation email arrives within a minute, from `orders@makolamarketplace.com`; its link signs you in. Then sign out and sign in again with a wrong password once and the right one once: both answers are about the password, never about a robot |
    | One sign-in for both sites | Open `store.staging…` | You are signed in there too |
    | Staff are separate | Open `admin.staging…` and `pos.staging…` in the same window | Both ask for a staff sign-in |
    | Order email | Place a pickup order on `kitchen.staging…` | The email "Your Makola order … is in" within about a minute |
    | Order management | Admin → Orders | The order is there; accept it |
    | Kitchen display | Admin → Devices → Add device → Kitchen display; on another screen open `https://admin.staging.makolamarketplace.com/kds/pair` and type the code | The order appears on the board; mark it ready: the email "Order … is ready for pickup" arrives |
    | Till | Admin → Devices → Add device → POS till; on the till's browser open `https://pos.staging.makolamarketplace.com/pair`, type the code, sign in, sell one item | The ticket appears on the display |
    | Staff | Admin → Staff → Invite staff | A temporary password is shown; that person can sign in |
    | Lost phone | Admin → Staff → that person → Access → Reset two-step sign-in | They are signed out; at the next sign-in they set up the authenticator app again |
    | Sales tax | Admin → Administration → Settings → the **Sales tax** card | Prepared food shows 8.25%, Confirmed |

    Do not go on until every row works. Staging is where mistakes are free.

### 7.9 Production, behind the launch switch

35. Bring `main` up to date and push. If you changed nothing on `staging` since step 29, `main` already holds the same commit and CI is already green for it: go to step 36.

    ```powershell
    git switch main
    git merge --ff-only staging
    git push origin main
    ```

    Wait for CI to be green for this commit on `main`.

36. **[You]** Deploy production: GitHub → **Actions → Deploy → Run workflow** → "Use workflow from": **main** → in the box type **`deploy production`** → **Run workflow**.

    **Worked if:** the run "Deploy production" is green. Until the root domain moves (§7.11) its smoke test checks the four app hosts only, and says so in a notice. **If not:** the table of step 29 applies, with the production values. "CI has not passed for …" means CI for this commit is still running or failed: wait or fix, then start Deploy again. "Type exactly: deploy production" means a typing slip.

37. Check Supabase as in step 30, in the **production** project (Site URL `https://makolamarketplace.com`).

38. Look at production:

    | Open | Must show |
    |---|---|
    | `https://kitchen.makolamarketplace.com`, `https://admin.makolamarketplace.com`, `https://pos.makolamarketplace.com`, `https://store.makolamarketplace.com` | The holding page ("… is opening soon") |
    | `https://admin.makolamarketplace.com/api/health` | `"status":"ok"`, `"env":"production"`, `"live":false`, `"database":"ok"`, `"server":"ok"` |
    | `https://makolamarketplace.com` | Still your **current** site: nothing has changed for customers |

### 7.10 Production set-up **[You]**

39. Load the business, once. Supabase → the **production** project → SQL Editor: paste all of `supabase/seed/01_business.sql` and **Run**. **Only this file.** It creates the location (9051 West Bellfort Ave, Houston), the Kitchen and Store divisions and outlets, opening hours (Monday to Saturday 9:00 to 21:00, Sunday 11:00 to 21:00), the Kitchen's prep station, the tax rates and the stock locations.

    **Worked if:** "Success. No rows returned", and this query returns `1, 2, 2, 14, 4, 2`:

    ```sql
    select (select count(*) from public.locations), (select count(*) from public.divisions),
           (select count(*) from public.division_locations), (select count(*) from public.division_location_hours),
           (select count(*) from public.tax_rates), (select count(*) from public.inventory_locations);
    ```

40. Check the **tax rate** (launch gate G-1). The file loads 8.25% on prepared food, marked confirmed (owner, 2026-12-22: Texas 6.25% + Houston 1% + METRO 1%), and placeholder rates for the Store's categories, which stay unconfirmed until the Store opens. In the production SQL Editor:

    ```sql
    select c.code, r.rate_bps, r.is_confirmed from public.tax_rates r join public.tax_categories c on c.id = r.tax_category_id order by 1;
    ```

    **Worked if:** four rows, and `prepared_food` shows `825` and `true`. From now on a rate is changed in **Admin → Administration → Settings → Sales tax** (the admin only, with the authenticator code), never with SQL: the screen keeps the history, and past orders keep the rate they were charged.

41. Open the staff hosts, and only them. Vercel → project → Settings → Environment Variables → add, environment **Production**: `MAKOLA_LIVE_APPS` = `landing,admin,pos`. Then deploy production again (step 36): a variable takes effect at the next deployment.

    **Worked if:** `https://admin.makolamarketplace.com` shows the staff sign-in, and `https://kitchen.makolamarketplace.com` still shows the holding page.

42. Create the production admin: the command of step 32 with the production values.

    ```powershell
    node scripts/create-first-admin.mjs --url https://<production-ref>.supabase.co --root makolamarketplace.com --username <your-username> --name "<Your Name>"
    ```

    Sign in at `https://admin.makolamarketplace.com/sign-in`, choose your password, set up the authenticator app.

    This command works only until a staff member has signed in and chosen a password; from then on every account is made in Admin → Staff. If the temporary password is lost before the first sign-in, run it again with another username and deactivate the unused account in Admin → Staff afterwards.

43. Set up the business in Admin ([ADMIN_QUICKSTART.md](ADMIN_QUICKSTART.md) describes each screen):

    | What | Where | Notes |
    |---|---|---|
    | Address, phone, time zone | Administration → Settings | The customer sites show these (ADR-107) |
    | Opening hours, holidays | Location → Opening hours | Correct anything the file loaded that is not right (Q-08) |
    | Ordering rules | Location → Ordering | Prep time, cut-off, accepting orders by hand or automatically, guest checkout. Leave **Card payment** off |
    | Sales tax | Administration → Settings → the **Sales tax** card | Check 8.25% on prepared food. A change applies to orders placed after it; only the admin sees the card |
    | The menu | Catalogue → Categories, Options & extras, Products | Every product needs a price, a category and a tax category. Keep the original photo files: Supabase's database backups do not include photos |
    | Staff | Administration → Staff → Invite staff | Each person gets a temporary password to change at first sign-in. Managers set up the authenticator app (G-6). A lost phone: open the person → Access → **Reset two-step sign-in**; if the phone was stolen, use **Reset password** as well. Give a second trusted person the Admin role: an admin cannot reset their own authenticator, so with only one admin a lost phone means the Supabase dashboard (§10) |
    | Kitchen displays | Devices → Add device → Kitchen display; on the screen open `https://admin.makolamarketplace.com/kds/pair` | Then **Kitchen settings** there: who gets the missed-order email |
    | The till | Devices → Add device → POS till; on the till open `https://pos.makolamarketplace.com/pair` | The till sells only from a paired device |

44. Prove the staff side works before customers can order: at the till, sell one real item. It must appear on the Kitchen display; mark it ready and handed over; find it under Admin → Orders and in Reports. Then check the tax on that order against step 40.

### 7.11 Launch **[You]**

45. Before the day: the open launch gates in [LAUNCH_READINESS.md §1](LAUNCH_READINESS.md#1-launch-gates-where-each-one-stands) (tax, privacy notice and terms text, backup drill, outage rehearsal), Google showing "Authenticating email with DKIM" (step 28), and [LAUNCH_DAY.md](LAUNCH_DAY.md) read through.

46. Open the Kitchen: Vercel → Environment Variables → Production → change `MAKOLA_LIVE_APPS` to **`landing,kitchen,admin,pos`**. Deploy production (step 36).

    **Worked if:** `https://kitchen.makolamarketplace.com` shows your menu, and `https://store.makolamarketplace.com` still shows its holding page. Place a real order from your phone: confirmation email, the order on the Kitchen display, ready email, handed over. That order is the acceptance test of the launch (M3.9).

    **To close the Kitchen again quickly:** Admin → Location → Ordering → **Pause online ordering** (immediate; the till keeps selling). To take the whole site back to the holding page, set `MAKOLA_LIVE_APPS` back to `landing,admin,pos` and deploy production.

47. Move the root domain and `www` to the new landing page. This is the only step that changes what your current customers see, so it is last, and you choose the day (Q-37). The Kitchen can run on `kitchen.makolamarketplace.com` for as long as you like before it.

    1. The day before: in Cloudflare, set the TTL of the `@` and `www` records to 1 minute.
    2. Vercel → Domains → add `makolamarketplace.com` (environment Production) and `www.makolamarketplace.com` (redirect to `makolamarketplace.com`). Vercel shows an **A record** value for the root (for example `76.76.21.21` or `216.198.79.1`: use the one shown) and the CNAME for `www`.
    3. Cloudflare: change `@` to that A record and `www` to that CNAME, both **DNS only**. Delete nothing else.
    4. Check, then tell the monitors:

       ```powershell
       pnpm check:dns --expect-live
       node scripts/check-uptime.mjs --root makolamarketplace.com
       ```

       GitHub → Settings → Secrets and variables → Actions → Variables: add `MAKOLA_DNS_EXPECT_LIVE` = `true`. From then on the production smoke test also checks the root host.

    **Worked if:** both commands end with `ok`, `https://makolamarketplace.com` shows the new landing page and `https://www.makolamarketplace.com` redirects to it, and a test email to your Google Workspace address still arrives. **To go back:** restore the two old records from the export of step 26 (the old site returns within minutes) and remove the variable.

### 7.12 Monitoring, backups and rollback

48. **Uptime monitor [You]** (Q-38). The external monitor is what wakes you up; set it up as in [LAUNCH_READINESS.md §2](LAUNCH_READINESS.md#2-uptime-monitor-q-38). In short: an UptimeRobot account (its free plan allows business use), one **keyword** monitor per host on `https://<host>/api/health`, every five minutes, alert when the keyword `"status":"ok"` is missing, to your phone and email. Add one more on any host that alerts when the keyword `"jobs":"late"` **is present**: it means the scheduled database jobs have stopped or order emails are stuck.

    What `/api/health` says:

    | Field | Meaning when it is not "ok" |
    |---|---|
    | `database` | The database did not answer. The whole site is down (503) |
    | `server` | The server's secret key is missing or refused: nobody can sign in (503) |
    | `jobs` | `late`: a job that runs every minute has not succeeded for five minutes, or an email has waited 15 minutes |
    | `live` | `false` is normal for an app behind the launch switch |
    | `version` | The deployed commit |

49. **The repository's own check.** GitHub → Settings → Secrets and variables → Actions → Variables:

    | Variable | Value |
    |---|---|
    | `MAKOLA_UPTIME_ROOTS` | `staging.makolamarketplace.com` now; after step 47, `makolamarketplace.com staging.makolamarketplace.com` |
    | `MAKOLA_DNS_ROOT` | `makolamarketplace.com` |

    The `Uptime` workflow then checks every host every two hours and DNS every morning, and GitHub emails you when a run fails. It is a second opinion, not the pager.

50. **Error reports (optional).** Create a Sentry project, add its DSN as `NEXT_PUBLIC_SENTRY_DSN` in Vercel (both environments) and deploy. Reports are scrubbed of URLs' query strings, cookies, request bodies and personal data before they leave.

51. **Backups.** On the Pro plan Supabase keeps a daily backup of each database for seven days: the project → Database → Backups. Product photos are not in it (keep your originals). Do the restore drill on **staging** before the launch and every quarter ([LAUNCH_READINESS.md §3](LAUNCH_READINESS.md#3-backup-and-restore-drill-g-3)). Point-in-time recovery (about $100 a month) can be added later if a day's orders become too much to lose.

52. **Rolling back the app.** A deployment that misbehaves is replaced by the previous one in about a minute: Vercel → project → **Deployments** → the last good Production deployment → **⋯ → Instant Rollback**. Vercel then stops moving the production domains to new deployments by itself: after the fix is deployed, open that new deployment → **⋯ → Promote to Production**.

    The database is not rolled back with it. That is why every migration must keep the previous app version working, and why each release goes to staging first.

53. **Rolling back the database.** Prefer a new migration that corrects the problem, deployed the usual way. Restoring a backup (Database → Backups → Restore) is for lost or damaged data only: it returns the whole database to that moment, so every order placed since is lost, and it takes the site down while it runs. Before a restore: pause online ordering, note the orders taken since the backup, and re-enter them afterwards as after an outage ([LAUNCH_READINESS.md §6](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039)).

54. **Every later release.**

    ```powershell
    git switch staging
    # ...the change, committed...
    git push origin staging          # CI, then staging deploys by itself
    # check the change on staging
    git switch main
    git merge --ff-only staging
    git push origin main             # CI only
    ```

    Then Actions → Deploy → Run workflow → `main` → `deploy production`.

    Quarterly: `pnpm check:dns`, look for DNS names that no longer point at anything you run (R-12), and rotate the Vercel and Supabase tokens (make the new one, replace the GitHub secret, delete the old one).

### 7.13 Later switches

Each of these is off at the Kitchen launch and has its own short procedure.

| Feature | To turn it on |
|---|---|
| **Card payment** (ADR-074, Q-02) | In Stripe add the endpoint `https://kitchen.makolamarketplace.com/api/webhooks/stripe` with the events `payment_intent.*`, `charge.succeeded`, `charge.updated`, `charge.refund.updated`, `refund.*` and `charge.dispute.*`. In Vercel set `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENTS_SWEEP_SECRET` (a value made as in step 22) and, with live keys, `MAKOLA_PAYMENTS_LIVE=true`. In the Supabase SQL Editor create the Vault secrets `payments_sweep_url` (`https://kitchen.makolamarketplace.com/api/payments/sweep`) and `payments_sweep_secret` (the same value as `PAYMENTS_SWEEP_SECRET`) with `select vault.create_secret('<value>', '<name>');`. Deploy, then look at Admin → Administration → Settings → **Online payments** (as the admin): it names the Stripe account and anything still missing. Then turn on Admin → Location → Ordering → Card payment, for both divisions. Test on staging with test keys first |
| **More bot protection** | Turnstile is already part of the launch (§7.4 step 12). If fake guest orders still appear, the fast switch is Admin → Location → Ordering → guest checkout off |
| **A dedicated email provider** | When a normal day passes about 1,000 emails (§5.4): an account with a provider that offers SMTP on port 465, its DNS records on a subdomain such as `mail.`, then the four `SMTP_*` values in GitHub and a deployment |
| **Continue with Google** (ADR-055) | Google OAuth credentials; in both `remotes` blocks of `supabase/config.jsonc` set `external.google.enabled` to `true` and give the `Deploy` workflow `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`; `MAKOLA_GOOGLE_SIGN_IN=true` in Vercel. This needs a small change to the workflow: ask for it |
| **The Store** | Phase 5. Until then `store.` is not in `MAKOLA_LIVE_APPS` |
| **Printing** | Phase 3b, after ADR-029 and the hardware test (§9) |

### 7.14 What has and has not been verified (2026-12-22)

| Verified locally | Not verified: needs the hosted accounts |
|---|---|
| Every migration applies to an empty database; the test suites pass on it | The first `supabase db push` to a hosted project (extensions and scheduled jobs are the standard hosted ones) |
| The first-admin command on an empty database: temporary password, forced change, authenticator, first invitation | The same against a hosted project's Auth API |
| `01_business.sql` loads on an empty database; a second run changes nothing | `supabase config push` of the `remotes` block (the file validates, including the SMTP values) |
| Order emails end to end on the local stack: order → queue → every-minute job → function → SMTP; the function's SMTP sign-in check; the deploy step's Vault part and value checks | The function's deployment and secrets on a hosted project, and SMTP on port 465 from the hosted Edge runtime |
| The flags of every CLI command in the workflows, against the installed versions | The Vercel custom environment `staging`, its domains and the manual production start on GitHub |
| A build with production settings: it refuses a missing project ref or key; the launch switch shows holding pages; unknown hosts get 404 | CI on GitHub's Linux machines (the first run is step 25) |
| The end-to-end tests, against the dev server and against a production build | Real DNS, certificates and cookies on `makolamarketplace.com` (the staging checks of step 34) |
| CAPTCHA protection on the local Supabase Auth: direct sign-in, sign-up and reset calls are refused, the app's own calls pass, and every sign-in test runs that way | `supabase config push` turning CAPTCHA protection on with the real secret; the real Turnstile widget on the hosted domains |
| The staff lockout rule, the tax screen and the authenticator reset, by database and browser tests | Gmail accepting the app password from the hosted Edge runtime and from Supabase Auth |

The first staging deployment (step 29) is where the right-hand column gets proven, one step at a time, with nothing at stake.

---

## 8. CORS and cross-origin behaviour

- The apps do not call each other over HTTP. Moving between apps is a normal link to `getAppUrl(...)`, a full page load.
- Browser → Supabase calls go to the Supabase API, which handles its own CORS.
- Browser → app calls (Server Actions and route handlers) are same-origin. Next.js rejects a Server Action whose `Origin` host differs from the request host, so `kitchen.` pages cannot invoke actions on `admin.` or `pos.`. `experimental.serverActions.allowedOrigins` stays **empty**. Mutating route handlers also call `assertSameOrigin`.
- The customer cookie being shared does **not** make cross-subdomain requests trusted. Every customer-site mutation is still same-origin only, and `SameSite=Lax` keeps the cookie off cross-site POSTs.
- No route sets `Access-Control-Allow-Origin: *`. If a cross-app endpoint is ever needed, it reads its allowlist from `trustedOrigins()` in `@makola/config` (the registry's five origins for the current environment) and never allows credentials from any other origin.
- The Local Bridge calls Supabase directly, not the web app, so it needs no CORS entry. The KDS browser calls only its own host (`admin.`) plus Supabase Realtime.
- Webhooks (`/api/webhooks/stripe`) are server-to-server and authenticated by signature, not by origin.

---

## 9. Location network requirements (KDS and Local Bridge)

The full specification is in [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §4](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#4-cloudlocal-communication). The table is the checklist to give whoever runs the location's network.

| Requirement | Details |
|---|---|
| **Outbound only** | Every connection starts inside the location. **No inbound ports, port forwarding or public IP** are needed or allowed |
| Outbound TCP 443 | To `<project-ref>.supabase.co` (HTTPS and WSS) from the bridge PC and from KDS screens; to `admin.makolamarketplace.com` from KDS screens; to `pos.makolamarketplace.com` from POS devices |
| TLS inspection | If a firewall inspects TLS, exempt those hosts. The bridge checks certificates and will not connect through an interception proxy whose root CA it does not trust |
| Printers | Fixed IP addresses (DHCP reservations), reachable from the bridge PC on TCP 9100. Recommended: a staff VLAN or separate SSID away from guest Wi-Fi |
| Bridge PC | Wired Ethernet if possible; never sleeps. Its status page is served only on `127.0.0.1:47613`, never on the LAN |
| Time | NTP enabled on the bridge PC and KDS screens. KDS timers use `server_now`, but TLS needs a correct clock |
| Internet outage | Cloud ordering, the KDS and cloud-routed printing stop. Follow the manual fallback ([LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §9.3](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#93-internet-outage-policy-and-manual-fallback-adr-039), ADR-039). No offline ordering is claimed. A Local Operations Server is approved for after K1 (§11, ADR-044) |

---

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `kitchen.localtest.me` does not load | No internet connection (DNS), or a router or corporate DNS that blocks names resolving to `127.0.0.1` | Add `127.0.0.1 localtest.me kitchen.localtest.me store.localtest.me admin.localtest.me pos.localtest.me` to the hosts file (`C:\Windows\System32\drivers\etc\hosts`, `/etc/hosts`) |
| `localtest.me:3000` shows the landing page on every subdomain | `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` is missing the port (`localtest.me` instead of `localtest.me:3000`) | Include the port in development |
| `404` on a valid page | You requested another app's path on this host (`localtest.me:3000/kitchen` instead of `kitchen.localtest.me:3000`), or the host is not in the registry | Use the subdomain URL; check `pnpm dev` started with the expected root domain (printed at startup) |
| `fetch failed … ENOTFOUND kitchen.localhost` (or a slow self-request) in server logs | Server code is fetching its own subdomain | Call the service directly (§3.6) |
| Signed in on Kitchen but signed out on POS or the back office | Expected: customer and staff accounts are separate (ADR-040). Staff sign in with a username on `admin.` and `pos.` | Sign in with the staff account |
| Customer sign-in on `kitchen.localhost` does nothing, or the customer is signed out on `store.` | You opened a `*.localhost` URL: browsers refuse the `Domain=localhost` cookie (R-30) | Use the `*.localtest.me` URLs and the root domain in `.env.example` (§3.8) |
| Opening `kitchen.…/admin` lands on `admin.…/kitchen` and asks for a sign-in | Expected: the back office moved to the staff host (ADR-042), and staff sessions are separate from customer sessions (ADR-040) | Update the bookmark; sign in with the staff username |
| KDS shows "Offline" or "Reconnecting" | The tablet lost Wi-Fi or the internet, or WSS to Supabase is blocked | Check the location network (§9). Actions stay disabled until a fresh snapshot loads |
| KDS on a LAN tablet will not pair or stay awake | The tablet is using HTTP on a non-localhost host | Use the tunnel option (§3.7) |
| Bridge status page says "cloud unreachable" | Outbound 443 blocked, TLS inspection, or a wrong clock | Check §9; see the bridge log in `C:\ProgramData\Makola\Bridge\logs` |
| Auth email link opens the landing page or says "redirect URL not allowed" | Redirect URL missing from `supabase/config.jsonc`: the top level (local) or the `remotes` block (staging, production) | Add the exact `/auth/confirm` URL for that host (§5.2); locally restart the stack (`pnpm db:stop`, `pnpm db:start`); for a hosted project, deploy |
| Auth emails never arrive locally | Local Supabase does not send real email | Open Mailpit at http://127.0.0.1:55324 |
| Server Action fails with "Invalid Server Actions request" | Request `Origin` does not match the host, often from a proxy rewriting `Host` | Behind a trusted proxy set `MAKOLA_TRUST_FORWARDED_HOST=true` and make sure the proxy sends `X-Forwarded-Host` |
| Session cookie not set in production | Cookie marked `Secure` on HTTP, or domain not yet on HTTPS | Wait for the certificate; never disable `Secure` in production |
| A host shows "… is opening soon" or "… is not open yet" | Expected: the app is not in `MAKOLA_LIVE_APPS` for this deployment (ADR-048) | Add it to the variable and deploy, only at its launch (§7.10, §7.11) |
| Build fails with "Invalid Makola environment configuration" | The environment guard (§4): a missing `SUPABASE_PROJECT_REF`, a URL for another project, or a production build on another root | Fix the Vercel variables for that environment (§4.1, §4.5) |
| `Deploy` fails at "Check the environment is configured" | A GitHub secret or variable is missing (the message names it), or the Supabase project refs are not recorded in the repository | §7.6 steps 23 and 24 |
| A staging page asks for a Vercel login | Vercel Authentication is on for the project | §7.5 step 16 |
| Order emails do not arrive; `/api/health` says `"jobs":"late"` | The order-email function, its secrets or the two Vault secrets are missing, or the SMTP account refuses the sign-in | Re-run the `Deploy` workflow and read its "Order emails" step; Supabase → Edge Functions → `notify-outbox` → Logs |
| `/api/health` answers 503 with `"server":"down"` | `SUPABASE_SECRET_KEY` in Vercel is missing, mistyped or another project's | Correct it for that environment (§4.1) and deploy |
| A staff member is told the username or password is incorrect although it is right | Five wrong tries in 15 minutes lock that username for 15 minutes | Wait 15 minutes. An admin can reset the password in Admin → Staff |
| A staff member lost the phone with the authenticator app | The second step cannot be completed | Another admin: Admin → Staff → that person → Access → **Reset two-step sign-in**. They are signed out everywhere and set up the app again at the next sign-in. The password is not changed: if the phone was stolen, press **Reset password** too |
| The only admin lost the authenticator app | No other admin can help | Supabase → Authentication → Users → that staff user → remove the MFA factor. The next sign-in asks to set up the authenticator again |
| A customer sees "We could not check that you are not a robot" | Turnstile could not run in their browser (a blocker, or Cloudflare unreachable), or the two Turnstile values in Vercel do not belong to the same widget | One customer: ask them to reload or try another browser. Everyone: compare `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel with the widget in Cloudflare → Turnstile, then deploy |
| Staff see "Too many attempts. Wait 15 minutes" | Five wrong passwords from that connection, or 20 from one connection for any usernames. A connection the person has signed in from in the last 30 days is counted on its own, so wrong tries made elsewhere do not lock the shop out (ADR-081) | Wait 15 minutes; a forgotten password is reset in Admin → Staff |
| Order emails stop and Gmail reports a sending limit | The sending mailbox passed 2,000 messages in 24 hours | Sending resumes by itself within 24 hours. An email is tried six times over about half an hour and then marked failed; it is not sent later, so tell customers by phone meanwhile (orders themselves are not affected). If it happens on a normal day, move to a dedicated provider (§7.13) |
| Certificate pending on Vercel | DNS not propagated, or a CAA record blocks Let's Encrypt | `pnpm check:dns`; set the record to DNS only; allow `letsencrypt.org` in CAA |
| `pnpm db:start` fails | Docker Desktop not running, or ports 55320–55329 taken | Start Docker; `pnpm db:stop`; check `netstat -ano \| findstr 553`. Stop only this project's stack: another project's `supabase_*` containers are not ours |

## 11. Location hostnames and the Local Operations Server (ADR-044; approved, built after K1)

> **Approved 2026-12-20; the software is built (2026-12-25, ADR-133), the domain and certificates are not.** The separate domain is still to be confirmed (Q-32). A shop server runs the same app with `MAKOLA_DEPLOYMENT=site`, `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=<site>.<ops-domain>` and its own Supabase URL and keys. It serves `admin.` and `pos.` only, and refuses a hosted Supabase project at start-up. Locally: `node scripts/site-dev.mjs web` (`admin.bellfort.localtest.me:3100`). Server set-up: [infra/site/README.md](../infra/site/README.md). Details: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §4 and §10.

| Item | Proposal |
|---|---|
| Separate domain | Location hostnames use their own registrable domain (`<ops-domain>`, e.g. `makola-ops.com`). The ADR-040 customer cookie (`Domain=.makolamarketplace.com`) is then never sent to an on-premises server |
| Hostnames | `pos.<site>.<ops-domain>`, `admin.<site>.<ops-domain>` (KDS at `/kds`). Registered in the app registry for the `site` deployment; built only by `getAppUrl()` |
| DNS | Split horizon: the LOS (dnsmasq) or the router answers these names with the LOS address, and DHCP on the staff VLAN hands out that resolver. **No public A records.** The names resolve during internet outages |
| Certificates | Let's Encrypt with DNS-01; `_acme-challenge` delegated by CNAME to a validation-only zone; renewal at one-third of the remaining lifetime; expiry alerted 21 days ahead. No private CA on devices |
| Network | Staff VLAN for the LOS, bridge, printers, POS and KDS; guest Wi-Fi isolated. The LOS accepts only TCP 443 from the staff VLAN (and SSH from management). No port forwarding, no public IP |
| Outbound from the LOS | TCP 443 to the cloud sync API and Supabase Realtime, the off-site backup store, the ACME CA and DNS provider, the update channel; NTP |
| Environment | `MAKOLA_DEPLOYMENT=site`, `MAKOLA_SITE_CODE`, local Supabase URL and keys (local secret key on the LOS server only), site credential for the sync API (never the cloud secret key) |
| Development | A site stack runs beside the cloud stack: a second local Supabase instance on its own ports, and site hosts under `*.site.localtest.me:3000` |
