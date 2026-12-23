# Makola Platform

Unified commerce platform for Makola Marketplace (Houston). It serves:

- the brand landing page;
- **Makola Kitchen** online ordering for customers;
- a staff **back office** with the Kitchen Display System (KDS);
- a unified **POS** for Kitchen and Store;
- later, **Makola Store**, and automatic printing through the Makola Local Bridge.

All of them run on one Supabase backend. Customers have one sign-in for the Kitchen and the Store; staff have separate accounts.

| App | Production | Local |
|---|---|---|
| Landing | https://makolamarketplace.com | http://localtest.me:3000 |
| Kitchen (customers) | https://kitchen.makolamarketplace.com | http://kitchen.localtest.me:3000 |
| Store (customers, reserved) | https://store.makolamarketplace.com | http://store.localtest.me:3000 |
| Back office and KDS (staff) | https://admin.makolamarketplace.com | http://admin.localtest.me:3000 |
| POS (staff) | https://pos.makolamarketplace.com | http://pos.localtest.me:3000 |

`localtest.me` and its subdomains resolve to `127.0.0.1` through public DNS. Browsers refuse a shared customer cookie on `localhost`, so local development uses this name instead; `http://localhost:3000` redirects there (ADR-049) ([DOMAIN §3.8](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md#38-development-root-domain-localtestme-r-30); offline, see the hosts-file fallback there).

**Status: Phase 1 started (2026-12-19).** The workspace, hostname routing for all five hosts, the landing page reproduction and the database for the business structure, staff permissions, catalogue, inventory, customers and the order core (pricing, order placement, fulfillment states, counter payments), the UI foundations (themes, primitives, POS shell; a component gallery at `admin.localtest.me:3000/_gallery`) and sign-in (customer accounts shared by Kitchen and Store; one staff sign-in across the back office and the POS, with workspaces, handoff between staff hosts and TOTP for managers; 351 pgTAP tests in total) are built and tested locally. The apps behind sign-in show placeholder pages; there is no ordering or catalogue screen yet. CI and the staging and production deployment workflows are written but not yet proven on the hosted services: the hosted accounts do not exist yet (the numbered deployment guide is [DOMAIN §7](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md#7-deployment-guide-from-no-accounts-to-live-and-checked)). Progress: [roadmap](docs/IMPLEMENTATION_ROADMAP.md#progress-2026-12-20). Start with [docs/PROJECT_MASTER.md](docs/PROJECT_MASTER.md).

## Getting started

Requires Node 24 and pnpm 11 (`corepack enable`).

```sh
pnpm install
cp .env.example .env.local      # at the repository root; the defaults work for local development
pnpm dev                        # http://localtest.me:3000 and the four subdomains above
```

The database needs Docker:

```sh
pnpm db:start                   # local Supabase on ports 55320–55329; applies migrations and seed
pnpm db:status                  # prints the URL and keys for .env.local
pnpm db:test                    # pgTAP tests
```

**Demo staff (local database only).** `supabase/seed/03_dev_staff.sql` creates these accounts, all with the password `makola-dev-password`. Sign in at http://admin.localtest.me:3000/sign-in or http://pos.localtest.me:3000/sign-in. Customer accounts are created at http://kitchen.localtest.me:3000/sign-up; their emails arrive in Mailpit (http://127.0.0.1:55324).

| Username | Roles | Lands on |
|---|---|---|
| `kcashier` | Cashier, Kitchen | The register on `pos.` |
| `unified` | Cashier, Kitchen and Store | The POS register (Kitchen first) |
| `kstaff` | Kitchen staff | Admin, Kitchen products |
| `kshift` | Kitchen staff and cashier | Admin, Kitchen products; **Switch app** opens the POS |
| `sstaff` | Store staff | Admin, Store products (view only) |
| `kmanager` | Kitchen manager | TOTP enrolment first (MFA), then Admin, Kitchen products |
| `smanager` | Store manager | TOTP enrolment first (MFA), then Admin, Store products |
| `gmanager` | Location manager and both division managers | The Admin dashboard after TOTP enrolment |
| `admin` | Platform administrator | TOTP enrolment, then the Admin dashboard |
| `nobody` | None | "No app has been assigned to you" |
| `suspended` | Kitchen staff, suspended | Refused with the uniform sign-in error |

| Command | What it does |
|---|---|
| `pnpm check` | Independence and secrets checks, formatting, typecheck, lint, CSS lint (no colours outside `packages/ui/src/tokens/`), unit tests (including token contrast) |
| `pnpm db:reset`, `pnpm db:test`, `pnpm db:lint` | Rebuild the local database from migrations and seed; run pgTAP; lint the SQL |
| `pnpm db:types`, `pnpm db:snapshot` | After a migration: regenerate `packages/database/src/types.gen.ts` and `supabase/snapshot/schema.sql` (both have `--check` for CI) |
| `pnpm build` then `pnpm test:e2e` | Production build, then every Playwright test (hosts, sign-in and sessions, cookies in three browsers, UI gallery accessibility, landing behaviour, video in five browsers, visual comparison). See [e2e/README.md](e2e/README.md) |
| `pnpm check:dns`, `pnpm check:uptime` | DNS hygiene for the real domain (read-only public DNS); `/api/health` on every host of the roots in `MAKOLA_UPTIME_ROOTS` or `--root` |
| `pnpm test:deployed` | The host checks against a deployment (`MAKOLA_E2E_ROOT=staging.makolamarketplace.com MAKOLA_E2E_SCHEME=https`) |
| `pnpm test:auth`, `pnpm test:auth-cookies` | Sign-in, workspaces, handoff and MFA (needs the local database with the demo seed); customer and staff cookie rules in Chrome, Edge and Firefox |

## Documentation

| | |
|---|---|
| [ADMIN_QUICKSTART.md](docs/ADMIN_QUICKSTART.md) | Set up the back office and add a first product (one page) |
| [PROJECT_MASTER.md](docs/PROJECT_MASTER.md) | Objectives, scope, requirements, acceptance criteria (authoritative) |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System structure, hostname routing, backend, deployment |
| [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | Schema, ER diagrams, order lifecycle, RLS |
| [SECURITY_AND_PERMISSIONS.md](docs/SECURITY_AND_PERMISSIONS.md) | Roles, permissions, sessions, cookies, CORS |
| [FUNCTIONAL_REQUIREMENTS.md](docs/FUNCTIONAL_REQUIREMENTS.md) | Features per actor, with release targets |
| [UI_UX_DESIGN_SYSTEM.md](docs/UI_UX_DESIGN_SYSTEM.md) | Landing page, Kitchen storefront, POS and KDS design specifications and tokens |
| [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](docs/LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md) | KDS, device pairing, print jobs and routing, Makola Local Bridge, outage policy |
| [DOMAIN_AND_ENVIRONMENT_SETUP.md](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md) | Local subdomains, env vars, DNS, HTTPS, Supabase redirects, location network |
| [IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Milestones and launch gates |
| [DECISIONS.md](docs/DECISIONS.md) | Architectural decision record (ADR-001 to ADR-043) |
| [KNOWN_ISSUES_AND_RISKS.md](docs/KNOWN_ISSUES_AND_RISKS.md) | Owner questions, risks, lessons learned |
| [ARCHITECTURE_REVIEW.md](docs/ARCHITECTURE_REVIEW.md) | 2026-12-19 architecture review: findings, corrections, decisions |

## Reference projects

`../makolalandingpage` and `../makola` are **read-only design references**. This project does not import, link or depend on them. See ADR-001.
