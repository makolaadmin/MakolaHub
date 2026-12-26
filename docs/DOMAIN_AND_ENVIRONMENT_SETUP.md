# Domain and Environment Setup

> Status: **updated 2026-12-26.** This page describes how the platform is set up: hosts, local development, every environment variable, Supabase, sessions, DNS, troubleshooting. **To deploy, follow [DEPLOY.md](DEPLOY.md)**: one path from no accounts to open for business.
>
> Development runs on **`localtest.me`** (§3.8). Every development URL below uses it.
>
> Related: [ARCHITECTURE.md §4 Hostname resolution](ARCHITECTURE.md#4-hostname-resolution-and-application-routing), [SECURITY_AND_PERMISSIONS.md §7 Sessions, cookies and CORS](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), [LAUNCH_READINESS.md](LAUNCH_READINESS.md), [DECISIONS.md](DECISIONS.md) ADR-003, ADR-010, ADR-040, ADR-042, ADR-048.

---

## 1. Application and domain map

| App id | Purpose | Production | Local development | At launch (ADR-083) |
|---|---|---|---|---|
| `landing` | Public brand site and the Makola account pages | `https://makolamarketplace.com` | `http://localtest.me:3000` | Live |
| `kitchen` | Kitchen online ordering for **customers only** | `https://kitchen.makolamarketplace.com` | `http://kitchen.localtest.me:3000` | Live |
| `store` | Store online shopping for **customers only** | `https://store.makolamarketplace.com` | `http://store.localtest.me:3000` | Live: opens with the Kitchen (DEPLOY §8) |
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

9. **Preview hosts.** Staging is the only shared test site (DEPLOY §5). For a one-off Vercel deployment on a `*.vercel.app` URL, which has no subdomains, the resolver accepts an `mk_preview_app` cookie set by visiting `/__preview/kitchen` (or `store`, `admin`, `pos`, `landing`), only when `MAKOLA_APP_ENV=preview` **and** the host ends in `.vercel.app`. This path never runs in production (a unit test asserts it). Every app then shares one origin, so customer and staff separation cannot be tested there; use staging for that.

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

This section is the one list of every value the platform needs: its name, where it goes, what staging and production hold, and where the value comes from. [DEPLOY.md](DEPLOY.md) tells you when to enter each one.

### 4.1 The app: Vercel → project → Settings → Environment Variables

Locally the same names live in `.env.local` at the repository root (§3.3). In Vercel, enter each value twice: once for the environment **Production** and once for the custom environment **staging** (DEPLOY §2).

| Variable | Staging | Production | Required | Where the value comes from |
|---|---|---|---|---|
| `MAKOLA_APP_ENV` | `preview` | `production` | Yes | Typed as shown |
| `NEXT_PUBLIC_MAKOLA_APP_ENV` | `preview` | `production` | Yes | The same value as `MAKOLA_APP_ENV` |
| `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | `staging.makolamarketplace.com` | `makolamarketplace.com` | Yes | Typed as shown. No `https://`, no port |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<staging-ref>.supabase.co` | `https://<production-ref>.supabase.co` | Yes | Supabase → the project → Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | starts with `sb_publishable_` | starts with `sb_publishable_` | Yes | Supabase → the project → Project Settings → API Keys → Publishable key |
| `SUPABASE_SECRET_KEY` | starts with `sb_secret_` | starts with `sb_secret_` | Yes. Tick **Sensitive** | Supabase → the project → Project Settings → API Keys → Secret keys. It bypasses every access rule: it goes in Vercel and nowhere else |
| `SUPABASE_PROJECT_REF` | the staging ref | the production ref | Yes in production; set it on staging too | The 20 letters in the project URL |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | the widget's Site key | the same value | Yes | Cloudflare → Turnstile → the widget (DEPLOY §2). It is public |
| `TURNSTILE_SECRET_KEY` | the widget's Secret key | the same value | Yes. Tick **Sensitive** | The same widget. The same value is also a GitHub secret (§4.2) |
| `MAKOLA_LIVE_APPS` | leave unset (every app is served) | **the launch switch** (DEPLOY §6 and §8): unset = landing only; then `landing,admin,pos`; at launch `landing,kitchen,store,admin,pos` (the Kitchen and the Store open together, ADR-083) | No | Typed as shown. Comma-separated app ids, or `all`. An app that is not listed shows its holding page and its APIs answer 404, except `/api/health` |
| `NEXT_PUBLIC_SENTRY_DSN` | optional | **set it before launch** (DEPLOY §7) | No: the build does not require it | Sentry → the project → Client Keys (DSN). Unset: no error reporting and no Sentry code is loaded, so errors alert no one |
| `MAKOLA_FINANCE_CODE_MINUTES` | optional | optional, for example `15` | No | The owner's choice (ADR-121). A whole number of minutes: Finance, and Reports with it, then ask for an authenticator code entered within that time. Unset or `0`: no lock. Anything else (`15m`, `abc`) stops the server at startup (MAK-047). Redeploy after changing it |

Leave these **unset** at launch. Each one turns on something that is not part of the launch:

| Variable | What it would turn on | When |
|---|---|---|
| `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENTS_SWEEP_SECRET`, `MAKOLA_PAYMENTS_LIVE` | Card payment at checkout (ADR-074). A build with only some of them set is refused | DEPLOY §10 |
| `MAKOLA_GOOGLE_SIGN_IN` | The "Continue with Google" button (ADR-055). It also needs Google credentials in Supabase Auth | DEPLOY §10 |
| `NEXT_PUBLIC_MAKOLA_URL_SCHEME` | Nothing useful: it defaults to `https` outside development | Never on Vercel |
| `MAKOLA_TRUST_FORWARDED_HOST` | Trusting the `X-Forwarded-Host` header. Vercel does not need it | Never on Vercel |
| `MAKOLA_BUILD_SHA` | The commit shown by `/api/health`. The `Deploy` workflow sets it during the build | Never by hand |
| `MAKOLA_DEPLOYMENT` | Shop-server mode (`site`): the build then serves only `admin.` and `pos.` on the shop's own domain (ADR-133) | Only on a shop server ([infra/site/README.md](../infra/site/README.md)); never on Vercel |

### 4.2 The pipeline: GitHub → repository → Settings → Secrets and variables → Actions

These are **repository** secrets and variables (the tabs "Secrets" and "Variables"), not environment ones: GitHub environments are not used, so this works on every GitHub plan.

| Name | Kind | Used for | Required | Where the value comes from |
|---|---|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Secret | Both | Yes | Supabase → your avatar → Account preferences → Access Tokens → Generate new token |
| `VERCEL_TOKEN` | Secret | Both | Yes | Vercel → your avatar → Account Settings → Tokens → Create, scope: your team |
| `VERCEL_ORG_ID` | Variable | Both | Yes | Vercel → team → Settings → General → Team ID (starts with `team_`) |
| `VERCEL_PROJECT_ID` | Variable | Both | Yes | Vercel → project → Settings → General → Project ID (starts with `prj_`) |
| `SMTP_HOST` | Variable | Both | Yes | The SMTP server: `smtp.gmail.com` for Google Workspace (§5.4) |
| `SMTP_USER` | Secret | Both | Yes | The full address of the Google Workspace mailbox that sends, for example `someone@makolamarketplace.com` |
| `SMTP_PASS` | Secret | Both | Yes | That mailbox's **app password** (16 letters, typed without spaces). Never the person's own password |
| `TURNSTILE_SECRET_KEY` | Secret | Both | Yes | The Turnstile widget's Secret key (DEPLOY §2): the same value as in Vercel. The pipeline gives it to Supabase Auth for CAPTCHA protection |
| `SMTP_FROM_ADDRESS` | Variable | Both | Yes | The address customers see: `orders@makolamarketplace.com`, an alias of that mailbox (DEPLOY §2) |
| `STAGING_NOTIFY_CRON_SECRET` | Secret | Staging | Yes | You make it up: 43 random characters (the command is in DEPLOY §3) |
| `PRODUCTION_NOTIFY_CRON_SECRET` | Secret | Production | Yes | The same command, run again: a different value |
| `STAGING_SUPABASE_DB_PASSWORD`, `PRODUCTION_SUPABASE_DB_PASSWORD` | Secret | One each | No | The database password you chose when creating each project. Without it the CLI signs in with the access token; set it only if the "Apply migrations" step reports a login failure |
| `SMTP_FROM_NAME` | Variable | Both | No (default `Makola`) | The sender name on sign-up and password emails |
| `NOTIFY_FROM_NAME` | Variable | Both | No (default `Makola Kitchen`) | The sender name on order emails |
| `MAKOLA_UPTIME_ROOTS` | Variable | Monitoring | No | Root domains the `Uptime` workflow checks, separated by spaces (DEPLOY §7 and §8) |
| `MAKOLA_DNS_ROOT` | Variable | Monitoring | No | `makolamarketplace.com`: turns on the daily DNS check |
| `MAKOLA_DNS_EXPECT_LIVE` | Variable | Monitoring and the production smoke test | No | `true` **only after** the root domain and `www` point at Vercel (DEPLOY §8) |

The Supabase project refs and the two root domains are **not** GitHub settings: the pipeline reads them from the repository (`supabase/config.jsonc` and `packages/config/src/deployments.ts`), where `node scripts/set-project-refs.mjs` writes them (DEPLOY §3).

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
| Staging | **New** project `makola-platform-staging` | Seeded once with `01_business.sql` and `02_catalogue.sql` (DEPLOY §5). **Never** `03_dev_staff.sql`: its password is public. Its first admin is made with `scripts/create-first-admin.mjs` |
| Production | **New** project `makola-platform-prod` | Never shared with the reference app's existing project. On the Pro plan: the free plan pauses a project after a week without activity and keeps no backups. It receives `01_business.sql` only, once, by hand (DEPLOY §6) |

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

The two `project_id` values are placeholders (`stagingprojectrefxxx`, `productionprojectref`) until the projects exist. `node scripts/set-project-refs.mjs` writes the real refs there and in `DEPLOYMENTS` (DEPLOY §3); a unit test fails if the two files disagree, and the `Deploy` workflow refuses to run while a placeholder remains.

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
- Gmail keeps the From address only if it is the mailbox's own address or one of its "Send mail as" addresses; otherwise it replaces it with the mailbox's own address. DEPLOY §2 step 4 sets up `orders@makolamarketplace.com` as such an address.
- The host, user, password and From address are GitHub secrets and variables (§4.2). The `Deploy` workflow gives them to Supabase Auth (`supabase config push`) and to the function (`supabase secrets set`), and then asks the function to sign in to the SMTP server. A wrong password stops the deployment with the server's message.
- Supabase's built-in mailer (two messages an hour, team addresses only) is never used.

**The domain's SPF record must list Google before launch.** Found 2026-12-20: the SPF record is `v=spf1 include:_spf.myjoyhosting.com ~all`. It does not list Google, although MX points to Google Workspace, and DMARC is `p=none`. Order emails now leave from Google under this domain, so without the fix many of them would land in spam. DEPLOY §2 step 4 and §4 add Google to SPF and turn on DKIM signing.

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

## 7. DNS, certificates and subdomain hygiene

The deployment steps are in [DEPLOY.md](DEPLOY.md), one path from no accounts to open (moved there on 2026-12-26). Older references to "DOMAIN §7.x step N" map like this: §7.1 to §7.5 → DEPLOY §2; §7.6 → §3; §7.7 → §4; §7.8 → §5; §7.9 and §7.10 → §6; §7.11 → §7 and §8; §7.12 → §9; §7.13 → §10.

**The zone before deployment** (public DNS, checked 2026-12-20 with `pnpm check:dns`): nameservers at Cloudflare; `@` and `www` proxied (orange cloud) to the current live site, a PHP site on Plesk hosting; MX at Google Workspace, plus one hosting-provider MX at priority 30; two `google-site-verification` TXT records and the SPF record (§5.4); `_dmarc` at `p=none`; no records for `kitchen`, `store`, `admin`, `pos`, `staging` or `staff-login`; no wildcard and no CAA. So DEPLOY §4 only adds records; nothing that exists changes until the root domain moves (DEPLOY §8).

**Every record is "DNS only" (grey cloud).** Vercel recommends connecting visitors directly, a proxied record gets in the way of Vercel's certificates, and behind Cloudflare's proxy every visitor would share Cloudflare's addresses, which breaks the sign-in limits. Use the CNAME target Vercel shows for this project, not the older `cname.vercel-dns.com`.

**Certificates.** Vercel issues and renews a Let's Encrypt certificate for each domain once its record resolves, and redirects HTTP to HTTPS. Production sends `Strict-Transport-Security: max-age=63072000`. Add `includeSubDomains; preload` only after every `*.makolamarketplace.com` name, including any email or marketing one, is confirmed HTTPS-only (R-12).

**Subdomain hygiene.** The customer session cookie is sent to every `*.makolamarketplace.com` host (ADR-040), so whoever controls a subdomain could receive it:
- every DNS name under the domain points only at infrastructure Makola controls;
- marketing pages, email tracking links and other third-party tools use a different domain;
- a CNAME is removed in the same change that retires the service it points to;
- no wildcard record: each app is added by name, so a mistyped subdomain gets no certificate and no response;
- `staff-login` has no records at all (§5.2).

`pnpm check:dns` checks the automatable part from public DNS: no wildcard, nothing on `staff-login`, a CAA record (if any) allowing Let's Encrypt, MX still present, and each app host pointing at Vercel and not proxied.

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
| A host shows "… is opening soon" or "… is not open yet" | Expected: the app is not in `MAKOLA_LIVE_APPS` for this deployment (ADR-048) | Add it to the variable and deploy, only at its launch (DEPLOY §6, §8) |
| Build fails with "Invalid Makola environment configuration" | The environment guard (§4): a missing `SUPABASE_PROJECT_REF`, a URL for another project, or a production build on another root | Fix the Vercel variables for that environment (§4.1, §4.5) |
| `Deploy` fails at "Check the environment is configured" | A GitHub secret or variable is missing (the message names it), or the Supabase project refs are not recorded in the repository | DEPLOY §3 |
| A staging page asks for a Vercel login | Vercel Authentication is on for the project | DEPLOY §2 step 7 |
| Order emails do not arrive; `/api/health` says `"jobs":"late"` | The order-email function, its secrets or the two Vault secrets are missing, or the SMTP account refuses the sign-in | Re-run the `Deploy` workflow and read its "Order emails" step; Supabase → Edge Functions → `notify-outbox` → Logs |
| `/api/health` answers 503 with `"server":"down"` | `SUPABASE_SECRET_KEY` in Vercel is missing, mistyped or another project's | Correct it for that environment (§4.1) and deploy |
| A staff member is told the username or password is incorrect although it is right | Five wrong tries in 15 minutes lock that username for 15 minutes | Wait 15 minutes. An admin can reset the password in Admin → Staff |
| A staff member lost the phone with the authenticator app | The second step cannot be completed | Another admin: Admin → Staff → that person → Access → **Reset two-step sign-in**. They are signed out everywhere and set up the app again at the next sign-in. The password is not changed: if the phone was stolen, press **Reset password** too |
| The only admin lost the authenticator app | No other admin can help | Supabase → Authentication → Users → that staff user → remove the MFA factor. The next sign-in asks to set up the authenticator again |
| A customer sees "We could not check that you are not a robot" | Turnstile could not run in their browser (a blocker, or Cloudflare unreachable), or the two Turnstile values in Vercel do not belong to the same widget | One customer: ask them to reload or try another browser. Everyone: compare `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel with the widget in Cloudflare → Turnstile, then deploy |
| Staff see "Too many attempts. Wait 15 minutes" | Five wrong passwords from that connection, or 20 from one connection for any usernames. A connection the person has signed in from in the last 30 days is counted on its own, so wrong tries made elsewhere do not lock the shop out (ADR-081) | Wait 15 minutes; a forgotten password is reset in Admin → Staff |
| Order emails stop and Gmail reports a sending limit | The sending mailbox passed 2,000 messages in 24 hours | Sending resumes by itself within 24 hours. An email is tried six times over about half an hour and then marked failed; it is not sent later, so tell customers by phone meanwhile (orders themselves are not affected). If it happens on a normal day, move to a dedicated provider (DEPLOY §10) |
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
