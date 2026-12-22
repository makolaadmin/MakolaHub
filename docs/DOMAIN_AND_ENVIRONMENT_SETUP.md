# Domain and Environment Setup

> Status: **Phase 0 specification, v2 (2026-12-19, after the architecture review).** Commands and file paths below describe the Phase 1 implementation (milestone M1.2 in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)). Until M1.2 is marked done, treat them as the target, not as working instructions.
>
> v2 changes:
> - the staff host `admin.` (ADR-042);
> - one customer sign-in for Kitchen and Store, with staff sessions kept separate (ADR-040, which supersedes ADR-004);
> - device tokens need no server secret (ADR-027);
> - KDS and Local Bridge network requirements (ADR-028, ADR-029);
> - the development cookie check and the `localtest.me` fallback (R-30).
>
> **2026-12-20 (M1.8):** the check failed in Chrome, so development now runs on **`localtest.me`** (§3.8). Every development URL below uses it.
>
> Related: [ARCHITECTURE.md §4 Hostname resolution](ARCHITECTURE.md#4-hostname-resolution-and-application-routing), [SECURITY_AND_PERMISSIONS.md §7 Sessions, cookies and CORS](SECURITY_AND_PERMISSIONS.md#7-sessions-cookies-and-cross-subdomain-security), [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md) ADR-003, ADR-010, ADR-040, ADR-042.

---

## 1. Application and domain map

| App id | Purpose | Production | Local development | Status |
|---|---|---|---|---|
| `landing` | Public brand site (reproduction of the reference landing page) | `https://makolamarketplace.com` | `http://localtest.me:3000` | Phase 1 |
| `kitchen` | Kitchen online ordering for **customers only** (reference storefront style, ADR-041) | `https://kitchen.makolamarketplace.com` | `http://kitchen.localtest.me:3000` | Phase 2–3 |
| `store` | Store online shopping for **customers only** | `https://store.makolamarketplace.com` | `http://store.localtest.me:3000` | **Reserved**: shows a holding page until Phase 5 |
| `admin` | Staff back office (Kitchen, later Store and platform), devices and printing; paired KDS displays at `/kds` | `https://admin.makolamarketplace.com` | `http://admin.localtest.me:3000` | Phase 2 onwards (ADR-042) |
| `pos` | Unified cashier POS (Kitchen and Store products) | `https://pos.makolamarketplace.com` | `http://pos.localtest.me:3000` | Phase 2 (ordering foundation) |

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

Until M1.3 adds Supabase, only the first three commands apply.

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
| http://store.localtest.me:3000 | Store "coming soon" holding page |
| http://admin.localtest.me:3000 | Staff sign-in, then the back office (`/kitchen` for the Kitchen dashboard). Demo staff: README |
| http://admin.localtest.me:3000/kds | KDS display pairing screen; screens are set up at `/kitchen/displays` |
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

## 4. Environment variables

Every variable is declared once, with a schema, in `packages/config/src/env.ts`. Server-only variables are read only by modules that start with `import "server-only"`. **Nothing secret ever has the `NEXT_PUBLIC_` prefix.**

| Variable | Scope | Example (dev) | Example (prod) | Purpose |
|---|---|---|---|---|
| `MAKOLA_APP_ENV` | server | `development` | `production` | `development` \| `preview` \| `production`. Drives URL scheme defaults, cookie `Secure`, guards |
| `NEXT_PUBLIC_MAKOLA_APP_ENV` | public | `development` | `production` | Same value, for client code (banners, analytics off in dev) |
| `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN` | public | `localtest.me:3000` | `makolamarketplace.com` | Root host **including the port in dev**. App hosts are derived: `kitchen.` + root |
| `NEXT_PUBLIC_MAKOLA_URL_SCHEME` | public | `http` | `https` | Defaults to `https` unless the env is `development` |
| `MAKOLA_TRUST_FORWARDED_HOST` | server | `false` | `false` | `true` only behind a reverse proxy you control |
| `MAKOLA_LIVE_APPS` | server | (unset: all) | (unset: `landing`), later `landing,kitchen,admin,pos` | Apps this deployment serves (ADR-048). Every page of another app shows its holding page; its APIs answer 404 except `/api/health`. Comma-separated app ids or `all` |
| `NEXT_PUBLIC_SENTRY_DSN` | public | (unset) | `https://…@….ingest.sentry.io/…` | Error reporting (ADR-048). Unset, or in development: off, and no Sentry code is loaded. A DSN is an identifier, not a secret |
| `NEXT_PUBLIC_SUPABASE_URL` | public | `http://127.0.0.1:55321` | `https://<new-ref>.supabase.co` | Supabase API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | `sb_publishable_…` | `sb_publishable_…` | Browser-safe key; grants only what RLS allows |
| `SUPABASE_SECRET_KEY` | **server secret** | `sb_secret_…` | `sb_secret_…` | Privileged key. Used only by `@makola/database/admin` (`packages/database/src/admin.ts`) for staff account creation and password resets (ADR-040), storage housekeeping and webhooks. Never given to devices, the bridge or the KDS |
| `SUPABASE_PROJECT_REF` | server | — | `<new-ref>` | Required in production, where `NEXT_PUBLIC_SUPABASE_URL` must be `https://<ref>.supabase.co`. Once the refs are recorded in `DEPLOYMENTS` (`packages/config/src/deployments.ts`), production refuses any other project and every other environment refuses the production one |
| `STRIPE_SECRET_KEY` | **server secret** | `sk_test_…` (or `rk_test_…`) | `sk_live_…` (after go-live approval, Q-02) | Online card payments (M3.6, ADR-074). Unset: Pay at pickup only. Test or live comes from the key; the publishable key must match |
| `STRIPE_WEBHOOK_SECRET` | **server secret** | `whsec_…` (local: made up by `pnpm payments:dev`, used by `pnpm stripe:forward`) | `whsec_…` from the endpoint in Stripe | Webhook signature verification (`/api/webhooks/stripe`) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | public | `pk_test_…` | `pk_live_…` | Stripe.js on the Pay page |
| `MAKOLA_PAYMENTS_LIVE` | server | `false` | `true` only with live keys | Live keys are refused without it; it refuses test keys (ADR-074) |
| `PAYMENTS_SWEEP_SECRET` | **server secret** | (set by `pnpm payments:dev`) | 24+ random characters | The payments job's shared secret; the same value is the Vault secret `payments_sweep_secret` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | public | (unset) | (unset until abuse appears) | Cloudflare Turnstile on customer sign-up and guest checkout (ADR-077). **Off unless both Turnstile keys are set**; with it off nothing from Cloudflare loads and the CSP does not allow it |
| `TURNSTILE_SECRET_KEY` | **server secret** | (unset) | from the Turnstile widget | Verifies the Turnstile token on the server. Never `NEXT_PUBLIC_` |

**No device secret.** Earlier drafts had a `POS_DEVICE_TOKEN_SECRET`; it has been removed. Device tokens (KDS displays, the Local Bridge and, if ADR-031 is approved, POS terminals) are random 256-bit values. Only their SHA-256 hash is stored in the database, and Postgres checks them (`private.require_device`, ADR-027). Nothing on the web server signs or verifies device tokens, so there is no key to leak.

**Local Bridge configuration** is not part of the web app's environment. Each installed bridge holds only:
- the environment's Supabase URL and publishable key, built into the signed installer for that release channel;
- `config.json` (environment, log level, status port; no secrets);
- after pairing, the device token in `token.dat`, protected with Windows DPAPI and file ACLs.

See [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §11](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#11-installation-and-configuration).

Files:

| File | Committed | Contents |
|---|---|---|
| `.env.example` | yes | Every variable, documented, with placeholders only |
| `.env.local` | **never** | Local development values (local Supabase keys) |
| Vercel project env (Production / Preview / Development) | n/a | Real values, set in the Vercel dashboard or `vercel env` |

Guards (built in M1.1):

- Validation runs at build (`next.config.ts`, production builds) and at startup (`instrumentation.ts`). Missing or contradictory values abort with a readable list. Verified: a production build without `SUPABASE_PROJECT_REF` fails before compiling.
- Environment pinning (`checkSupabaseTarget`, ADR-048): production needs its own root domain and project; a development or preview server refuses to start if `SUPABASE_PROJECT_REF` or the Supabase URL is the production project; staging must use the staging project once its ref is recorded.
- A production build refuses `sk_test_` Stripe keys once `MAKOLA_PAYMENTS_LIVE=true`, and refuses `sk_live_` keys without it.
- `pnpm check:secrets` (CI) fails if a `NEXT_PUBLIC_*` variable name contains `SECRET`, `SERVICE`, or `PRIVATE`, or if a server-only module is imported from a client component.

---

## 5. Supabase configuration

### 5.1 Projects

| Environment | Supabase project | Notes |
|---|---|---|
| Local | Docker stack from `pnpm db:start` | Reset freely |
| Preview / staging | **New** project `makola-platform-staging` | Seeded once with `01_business.sql` and `02_catalogue.sql` (test data). **Never** `03_dev_staff.sql`: its password is public |
| Production | **New** project `makola-platform-prod` | Created at M1.9. Never shared with the reference app's existing project. Needs a paid plan: the free plan pauses inactive projects and has no daily backups or point-in-time recovery, which the deploy order relies on (Q-38) |

The reference application's Supabase projects (including its production project) are **not** used by this platform. See [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md) Q-01 about whether any data must be imported.

### 5.2 Auth URL configuration

Local (`supabase/config.jsonc`; Supabase CLI 3 writes JSONC instead of `config.toml`):

```jsonc
"auth": {
  "site_url": "http://localtest.me:3000",
  "additional_redirect_urls": [
    "http://localtest.me:3000/auth/confirm",
    "http://kitchen.localtest.me:3000/auth/confirm",
    "http://store.localtest.me:3000/auth/confirm",
    "http://localtest.me:3000/auth/callback",
    "http://kitchen.localtest.me:3000/auth/callback",
    "http://store.localtest.me:3000/auth/callback"
  ]
}
```

Production (Supabase dashboard → Authentication → URL Configuration):

| Setting | Value |
|---|---|
| Site URL | `https://makolamarketplace.com` |
| Redirect URLs | `https://makolamarketplace.com/auth/confirm`, `https://kitchen.makolamarketplace.com/auth/confirm`, `https://store.makolamarketplace.com/auth/confirm`, and the same three hosts with `/auth/callback` (Continue with Google, ADR-055) |

List exact URLs, with no `**` wildcards, in production. Staging uses the same list on `*.staging.makolamarketplace.com`.

**These settings live in the repository**, in the `remotes` block of `supabase/config.jsonc` (staging and production): site URL, redirect URLs, email confirmation **on** (FR-C-40), minimum password length 8, the email templates, and higher auth rate limits (R-38). The `Deploy` workflow applies them with `supabase config diff` and `supabase config push` (ADR-048). The block is commented out until the projects exist, because the CLI refuses a placeholder ref. The dashboard is not edited by hand, except for SMTP (§5.4).

Only the **customer** sites appear in the list (ADR-040):
- **Staff accounts receive no auth emails.** Their login address is synthetic and non-deliverable, and managers reset passwords in the back office. So `admin.` and `pos.` need no redirect URL.
- **The landing page has no sign-in.**
- Fewer allowed redirect targets means fewer places an attacker can send an auth link.

**Staff login domain.** `staff-login.makolamarketplace.com` exists only inside login addresses such as `{staff_member_id}@staff-login.makolamarketplace.com`. It must have **no DNS records**: no MX, A or CNAME. The outbound mailer is configured to drop any message to that domain, as a second guard.

### 5.3 Email links

Email templates (`supabase/templates/*.html`) use the token-hash flow so a link opens on the app that requested it:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm your email</a>
```

`RedirectTo` is always `getAppUrl(<current customer app>, "/auth/confirm")`. The `/auth/confirm` route on the main site, `kitchen.` and `store.`:
- verifies the token on the server (`verifyOtp`);
- sets the shared customer cookie `mk-cust`;
- redirects to a **same-host** path from the `next` parameter, which must be a relative path (absolute URLs are rejected).

### 5.4 Sending auth email (staging and production)

Supabase's built-in mailer is limited to a few messages an hour and is not for production. Staging and production send through a transactional email provider over SMTP (Q-39), configured per project:
- The SMTP host, user and password are set in the Supabase dashboard (or in the `remotes` block with `env()` values from GitHub secrets, never in the file).
- The sender is a subdomain such as `mail.makolamarketplace.com` or `notify.makolamarketplace.com`, so the provider's SPF and DKIM records do not touch the domain's Google Workspace mail.
- Raise `rate_limit.email_sent` once SMTP works.

**Finding (2026-12-20).** The domain's SPF record is `v=spf1 include:_spf.myjoyhosting.com ~all`. It does not list Google, although MX points to Google Workspace, and DMARC is `p=none`. That is outside this platform, but it means mail sent from Google accounts on this domain can fail SPF. Fix it, with the owner's IT contact, when the sending subdomain is added.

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

## 7. Production deployment

### 7.1 Platform

**Vercel**, one project (`makola-platform`) with root directory `apps/web` (ADR-010). Node.js 24 runtime. The Vercel project's framework preset is Next.js and the install command is `pnpm install --frozen-lockfile` (both also in `apps/web/vercel.json`). Commercial use needs a paid Vercel plan (Q-38).

**Deploys come from GitHub Actions, not from Vercel's Git integration** (ADR-048). `apps/web/vercel.json` turns off Git deployments for `main` and `staging`. The `Deploy` workflow runs after CI passes, in this order: migrations, auth settings, `vercel build`, `vercel deploy --prebuilt`, then a smoke test (`hosts` checks and `check:uptime`). Production waits for a manual approval. Other branches still get Vercel previews (§7.5).

### 7.2 Domains on the Vercel project

Add all of these to the single project (Project → Settings → Domains):

| Domain | Configuration |
|---|---|
| `makolamarketplace.com` | Primary |
| `www.makolamarketplace.com` | Redirect 308 → `makolamarketplace.com` |
| `kitchen.makolamarketplace.com` | Production (holding page until the Kitchen launch, `MAKOLA_LIVE_APPS`) |
| `store.makolamarketplace.com` | Production (holding page until Phase 5) |
| `admin.makolamarketplace.com` | Production (ADR-042; holding page until the Kitchen launch) |
| `pos.makolamarketplace.com` | Production (holding page until the Kitchen launch) |
| `staging.`, `kitchen.staging.`, `store.staging.`, `admin.staging.`, `pos.staging.` | Added individually, not assigned to a branch: the `Deploy` workflow points them at each staging deployment with `vercel alias set` |

### 7.3 DNS records

At the DNS host for `makolamarketplace.com`. The current host is unknown (Q-07). The reference app's hosting plan used **Cloudflare in DNS-only mode (grey cloud)**, which is the recommendation here too (ADR-010). Values are Vercel's published defaults; confirm them in the Vercel domain screen at setup time, because Vercel may show project-specific targets. With Cloudflare, every record below must be **DNS only**. Proxied (orange cloud) records interfere with Vercel certificate issuance and caching.

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `@` | `76.76.21.21` | 3600 |
| CNAME | `www` | `cname.vercel-dns.com.` | 3600 |
| CNAME | `kitchen` | `cname.vercel-dns.com.` | 3600 |
| CNAME | `store` | `cname.vercel-dns.com.` | 3600 |
| CNAME | `admin` | `cname.vercel-dns.com.` | 3600 |
| CNAME | `pos` | `cname.vercel-dns.com.` | 3600 |
| CNAME | `staging`, `kitchen.staging`, `store.staging`, `admin.staging`, `pos.staging` | `cname.vercel-dns.com.` | 3600 |
| TXT | as shown by Vercel | domain verification token | 3600 |

Existing records (MX for email, other TXT records) must be kept. **Before changing DNS, export the current zone** (Cloudflare → DNS → Records → Export).

**Current state (public DNS, checked 2026-12-20 with `pnpm check:dns`; Q-07 partly answered):**

| Record | Today | Change at go-live |
|---|---|---|
| Nameservers | Cloudflare (`bradley`, `phoenix`) | None: records are added in Cloudflare |
| `@` and `www` | **Proxied** by Cloudflare (orange cloud) to a PHP site on Plesk hosting: the current live landing page. `www` → 301 to the apex | Replaced by the Vercel records, DNS only, **only when the owner approves the cut-over** (Q-37). Until then the new landing page is reachable on staging |
| MX | Google Workspace (5 records), plus `_dc-mx.…` at priority 30 from the hosting provider | Kept unchanged |
| TXT | Two `google-site-verification` records; SPF (see §5.4) | Kept; Vercel's verification TXT is added |
| `_dmarc` | `p=none` | Kept |
| `kitchen`, `store`, `admin`, `pos`, `staging.*` | No records | Added (CNAME, DNS only) |
| `staff-login` | No records (correct) | Never added |
| Wildcard, CAA | None | None needed |

So the four app subdomains and staging can be added without touching the live site or email. Only the apex and `www` move the current site, and they move last.

Wildcard records (`*.makolamarketplace.com`) are **not** used. Each app is added explicitly, so a typo'd subdomain gets no certificate and no response.

**Subdomain hygiene matters more since ADR-040.** The customer cookie is sent to every `*.makolamarketplace.com` host, so anyone who controls a subdomain could receive it. The rules:
- every DNS name under the domain points only at infrastructure Makola controls;
- marketing pages, email-service tracking links and other third-party tools use a different domain;
- a CNAME is removed in the same change that retires the service it points to;
- a quarterly review looks for dangling records (R-12);
- `staff-login` has no records at all (§5.2).

`pnpm check:dns` (scripts/check-dns.mjs) checks the automatable part from public DNS: no wildcard, nothing on `staff-login`, a CAA record (if any) allowing Let's Encrypt, MX still present, and each app host pointing at Vercel and not proxied (`--expect-live`). The `Uptime` workflow runs it daily once the repository variable `MAKOLA_DNS_ROOT` is set.

### 7.4 HTTPS and certificates

- Vercel issues and renews Let's Encrypt certificates for each domain automatically once DNS resolves. TLS terminates at Vercel's edge.
- HTTP → HTTPS redirect is automatic on Vercel.
- `Strict-Transport-Security: max-age=63072000` is sent by `next.config.ts` in production. Add `includeSubDomains; preload` only after every `*.makolamarketplace.com` host, including any email or marketing subdomains, is confirmed HTTPS-only (tracked as risk R-12).

### 7.5 Preview deployments

Per-branch Vercel preview URLs (`makola-platform-git-<branch>.vercel.app`) do not have subdomains, so hostname routing cannot pick an app. Two mechanisms:

1. **Staging** (primary): the `staging` branch is served at `*.staging.makolamarketplace.com` with `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=staging.makolamarketplace.com` and the staging Supabase project.
2. **Ad-hoc previews**: when `MAKOLA_APP_ENV=preview` **and** the host ends in `.vercel.app`, the resolver accepts an `mk_preview_app` cookie set by visiting `/__preview/kitchen` (or `store`, `admin`, `pos`, `landing`). This code path is compiled out when `MAKOLA_APP_ENV=production` and is covered by a unit test asserting it cannot activate in production. On a preview host every app shares one origin, so customer/staff separation **cannot** be tested there; use staging for that.

### 7.6 Go-live order (M1.9 and the Kitchen launch)

**M1.9 (infrastructure; production stays behind the launch gate):**
1. Provision the accounts and settings in §7.7.
2. Push to `staging`. The `Deploy` workflow applies migrations and auth settings to the staging project, deploys, aliases the five staging names and runs the smoke test. Load the staging seed once (§7.7 step 9).
3. On staging: `MAKOLA_E2E_ROOT=staging.makolamarketplace.com MAKOLA_E2E_SCHEME=https pnpm test:deployed`. Then the cookie check by hand: sign up as a test customer on `kitchen.staging…` (the confirmation email arrives through SMTP), confirm that `store.staging…` shows the signed-in account, and that `admin.staging…` and `pos.staging…` still ask for a staff sign-in. Check R-38 there: sign-ins from several devices are not rate-limited together.
4. Merge to `main` and approve the production deployment. Production serves the landing page; every other host shows its holding page (`MAKOLA_LIVE_APPS` unset).
5. Add the four app subdomains to Vercel and their CNAMEs (DNS only) in Cloudflare; wait for certificates; `pnpm check:dns`.
6. Apex and `www`: only after the owner approves the cut-over (Q-37). Switch them to the Vercel records, DNS only, then run `pnpm check:dns -- --expect-live`.

**Kitchen launch (M3.9):**
7. Load the production business rows once, after Q-08 and Q-14 (§7.7 step 10), and enter the real menu.
8. Set `MAKOLA_LIVE_APPS=landing,kitchen,admin,pos` and redeploy. Repeat the smoke test and the cookie check on production.
9. Pair the KDS displays at each location (`admin.makolamarketplace.com/kds`). If K1 includes printing, install and pair the Local Bridge and run the print checks in [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §12.3](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#123-testing).

### 7.7 Provisioning checklist (owner, M1.9)

These steps need the owner's accounts, payment details or DNS access. The repository side (workflows, settings, checks) is ready. Each step names what it unblocks.

| # | Step | Where | Result to record |
|---|---|---|---|
| 1 | Export the Cloudflare zone and keep the file | Cloudflare | A backup before any DNS change |
| 2 | Push the repository to GitHub (private) | GitHub | CI runs for the first time (R-32) |
| 3 | Create the GitHub environments `staging` and `production`. Give `production` required reviewers (the owner) and restrict it to `main` | GitHub → Settings → Environments | The manual approval (ADR-048) |
| 4 | Create the Supabase projects `makola-platform-staging` and `makola-platform-prod` in a US region close to Houston. Production on a paid plan with point-in-time recovery (Q-38) | Supabase | Two project refs and two database passwords |
| 5 | Record the refs: uncomment the `remotes` block in `supabase/config.jsonc` with them, and set `supabaseProjectRef` in `DEPLOYMENTS`; commit | Repository | `config push` and the environment guards target the right projects |
| 6 | Create the Vercel project `makola-platform` (root `apps/web`, Node 24) on a paid team plan (Q-38). Add the eleven domains of §7.2 | Vercel | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` |
| 7 | Set the Vercel environment variables: **Production**: `MAKOLA_APP_ENV` and `NEXT_PUBLIC_MAKOLA_APP_ENV` = `production`, `NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN=makolamarketplace.com`, the production Supabase URL, publishable key, secret key and `SUPABASE_PROJECT_REF`; `MAKOLA_LIVE_APPS` unset. **Preview, branch `staging`**: `preview`, `staging.makolamarketplace.com`, the staging project's values. Optional on both: `NEXT_PUBLIC_SENTRY_DSN` | Vercel → Settings → Environment Variables | Builds pass the environment guard |
| 8 | GitHub environment values. Variables: `SUPABASE_PROJECT_REF`, `MAKOLA_ROOT_DOMAIN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. Secrets: `SUPABASE_ACCESS_TOKEN` (a token for a user who can manage only these projects), `SUPABASE_DB_PASSWORD`, `VERCEL_TOKEN` (scoped to the team) | GitHub → each environment | The `Deploy` workflow can run |
| 9 | Staging seed, once: `pnpm supabase db push --remote=<staging-ref> --include-seed` (business rows and demo catalogue only, from the `remotes` block) | Terminal | Staging has outlets and a menu to test with |
| 10 | Production business rows, once, at the Kitchen launch after Q-08 and Q-14: run `supabase/seed/01_business.sql` (with the confirmed address) through the SQL editor or `psql`, and record it in the launch log | Supabase | Production has its location, divisions and outlets |
| 11 | SMTP for auth email (Q-39): provider account, sending subdomain with SPF and DKIM, SMTP settings on both projects | Provider, Cloudflare, Supabase | Customer confirmation and reset emails |
| 12 | Sentry project (optional, recommended): copy the DSN into the Vercel variables | Sentry | Error reports (scrubbed, ADR-048) |
| 13 | Repository variables for monitoring: `MAKOLA_UPTIME_ROOTS` (`makolamarketplace.com staging.makolamarketplace.com`), `MAKOLA_DNS_ROOT` (`makolamarketplace.com`), and `MAKOLA_DNS_EXPECT_LIVE=true` after the apex moves. **And the external uptime monitor (owner decision 2026-12-21, Q-38):** a free UptimeRobot or Better Stack account with keyword monitors on the `/api/health` URLs, set up as in [LAUNCH_READINESS §2](LAUNCH_READINESS.md#2-uptime-monitor-q-38) | GitHub → Settings → Variables; the monitor's dashboard | The `Uptime` workflow runs; alerts by text and email |
| 14 | Online card payments, when Q-02 is answered (ADR-074): in Stripe, add the endpoint `https://kitchen.<root>/api/webhooks/stripe` with the events `payment_intent.*`, `charge.succeeded`, `charge.updated`, `charge.refund.updated`, `refund.*` and `charge.dispute.*`; set `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENTS_SWEEP_SECRET` (and `MAKOLA_PAYMENTS_LIVE=true` with live keys) in Vercel; in the Supabase SQL editor create the Vault secrets `payments_sweep_url` (`https://kitchen.<root>/api/payments/sweep`) and `payments_sweep_secret` (the same value); then turn on Admin → Ordering → Card payment | Stripe, Vercel, Supabase, Admin | Pay now at checkout |
| 15 | Bot protection, only if fake sign-ups or guest orders appear (ADR-077): add a Turnstile widget for the `kitchen.` and `store.` hosts and set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel ([LAUNCH_READINESS §7](LAUNCH_READINESS.md#7-bot-protection-turnstile)) | Cloudflare, Vercel | Turnstile on sign-up and guest checkout |

**Data API schemas.** The hosted API exposes only `public` and `api` (`api.schemas` in `supabase/config.jsonc`; `graphql_public` was removed in M3.8). The `Deploy` workflow's `supabase config push` applies it; check once in Supabase → Settings → Data API that *Exposed schemas* lists exactly those two.

Locally: put test keys in `.env.local`, run `pnpm payments:dev` (Vault secrets, `PAYMENTS_SWEEP_SECRET` and a local `STRIPE_WEBHOOK_SECRET`), restart `pnpm dev`, and run `pnpm stripe:forward` in a second terminal to deliver Stripe's test events (no Stripe CLI needed).

No step puts a secret in the repository. Project refs, root domains and the Sentry DSN are identifiers, not secrets.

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
| Auth email link opens the landing page or says "redirect URL not allowed" | Redirect URL missing from `supabase/config.jsonc` (local) or the dashboard list (prod) | Add the exact `/auth/confirm` URL for that host (§5.2); restart `pnpm db:start` locally |
| Auth emails never arrive locally | Local Supabase does not send real email | Open Mailpit at http://127.0.0.1:55324 |
| Server Action fails with "Invalid Server Actions request" | Request `Origin` does not match the host, often from a proxy rewriting `Host` | Behind a trusted proxy set `MAKOLA_TRUST_FORWARDED_HOST=true` and make sure the proxy sends `X-Forwarded-Host` |
| Session cookie not set in production | Cookie marked `Secure` on HTTP, or domain not yet on HTTPS | Wait for the certificate; never disable `Secure` in production |
| A host shows "… is opening soon" or "… is not open yet" | Expected: the app is not in `MAKOLA_LIVE_APPS` for this deployment (ADR-048) | Add it to the variable and redeploy, only at its launch |
| Build fails with "Invalid Makola environment configuration" | The environment guard (§4): a missing `SUPABASE_PROJECT_REF`, a URL for another project, or a production build on another root | Fix the Vercel variables for that environment |
| `Deploy` fails at "Check the environment is configured" | A GitHub environment variable or secret is missing, or the `remotes` block for that ref is still commented out | §7.7 steps 5 and 8 |
| Certificate pending on Vercel | DNS not propagated, or a CAA record blocks Let's Encrypt | Check `dig kitchen.makolamarketplace.com`; allow `letsencrypt.org` in CAA |
| `pnpm db:start` fails | Docker Desktop not running, or ports 55320–55329 taken | Start Docker; `pnpm db:stop`; check `netstat -ano \| findstr 553`. Stop only this project's stack: another project's `supabase_*` containers are not ours |

## 11. Location hostnames and the Local Operations Server (ADR-044; approved, built after K1)

> **Approved 2026-12-20, built in Phase L after K1.** The separate domain is still to be confirmed (Q-32). Details: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §4 and §10.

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
