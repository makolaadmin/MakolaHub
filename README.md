# Makola Platform

Unified commerce platform for Makola Marketplace (Houston). One Supabase backend serves:

- the **main site** (the brand landing page), with one checkout for dishes and groceries;
- **Makola Kitchen** and **Makola Store** online ordering. They launch together (ADR-083): one cart, one payment, one pickup;
- **Admin**, the staff back office: orders, catalogue, customers, promotions, rewards and adverts, stock, suppliers and purchasing, finance and reports, assets and maintenance, staff, settings and devices;
- the **Kitchen and Store displays** (KDS);
- the **POS** till for both divisions, with a second screen for the customer;
- the **shop server** (Phase L, ADR-133), built and on trial; it stays off until its open items are done.

Automatic printing through the Makola Local Bridge (Phase 3b) is not built. Offline operation is not claimed: an internet outage follows the manual fallback (ADR-039).

Customers have one sign-in for the Kitchen and the Store. Staff have separate accounts, and staff pages live only on `admin.` and `pos.` (ADR-040, ADR-042).

| App | Production | Local |
|---|---|---|
| Main site | https://makolamarketplace.com | http://localtest.me:3000 |
| Kitchen (customers) | https://kitchen.makolamarketplace.com | http://kitchen.localtest.me:3000 |
| Store (customers) | https://store.makolamarketplace.com | http://store.localtest.me:3000 |
| Admin and displays (staff) | https://admin.makolamarketplace.com | http://admin.localtest.me:3000 |
| POS (staff) | https://pos.makolamarketplace.com | http://pos.localtest.me:3000 |

`localtest.me` and its subdomains resolve to `127.0.0.1` through public DNS. Browsers refuse a shared customer cookie on `localhost`, so local development uses this name instead; `http://localhost:3000` redirects there (ADR-049). Offline, see the hosts-file fallback in [DOMAIN §3.8](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md#38-development-root-domain-localtestme-r-30).

## Status (2026-12-26)

**Built and tested locally; not deployed yet.**
- Every database, unit and end-to-end suite passes locally, apart from causes in the local environment only (see [LAUNCH_READINESS §8](docs/LAUNCH_READINESS.md#8-checks-to-run-before-launch) for the commands).
- The pre-deployment audit's critical and high findings are fixed (ADR-137 to ADR-144), and the owner's decisions on it are built (ADR-145). What remains of the audit is listed in [KNOWN_ISSUES §8](docs/KNOWN_ISSUES_AND_RISKS.md#8-audit-backlog-2026-12-26).
- Card payment is built and switched off for launch.
- The hosted accounts (Supabase, Vercel, Cloudflare, GitHub CI) are not set up yet. The deployment path is [DOMAIN §7](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md#7-deployment-guide-from-no-accounts-to-live-and-checked). What must be true before production is the go / no-go list in [LAUNCH_READINESS §9](docs/LAUNCH_READINESS.md#9-production-go--no-go).

Start with [docs/PROJECT_MASTER.md](docs/PROJECT_MASTER.md). The current milestones are in the [roadmap](docs/IMPLEMENTATION_ROADMAP.md).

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
| `psuper` | POS supervisor, whole location | The POS register; voids and the cutoff override |
| `kstaff` | Kitchen staff | Admin, Kitchen |
| `kshift` | Kitchen staff and cashier | Admin, Kitchen; **Switch app** opens the POS |
| `sstaff` | Store staff | Admin, Store |
| `kmanager` | Kitchen manager | Authenticator enrolment first, then Admin, Kitchen |
| `smanager` | Store manager | Authenticator enrolment first, then Admin, Store |
| `gmanager` | Location manager and both division managers | Authenticator enrolment, then the location dashboard |
| `admin` | Platform administrator | Authenticator enrolment, then the workspace selector |
| `nobody` | None | "No app has been assigned to you" |
| `suspended` | Kitchen staff, suspended | Refused with the uniform sign-in error |

| Command | What it does |
|---|---|
| `pnpm check` | Independence, secrets and migration-compatibility checks, formatting, typecheck, lint, CSS lint (no colours outside `packages/ui/src/tokens/`), unit tests |
| `pnpm db:reset`, `pnpm db:test`, `pnpm db:lint` | Rebuild the local database from migrations and seed; run pgTAP; lint the SQL |
| `pnpm db:types`, `pnpm db:snapshot` | After a migration: regenerate `packages/database/src/types.gen.ts` and `supabase/snapshot/schema.sql` (both have `--check` for CI) |
| `pnpm db:concurrency`, `pnpm load:rate-limits` | Parallel orders for the last unit; sign-in, sign-up, reset and pairing limits under parallel bursts |
| `pnpm build` then `pnpm test:e2e` | Production build, then the Playwright tests. See [e2e/README.md](e2e/README.md) |
| `pnpm check:dns`, `pnpm check:uptime` | DNS hygiene for the real domain (read-only public DNS); `/api/health` on every host of the roots in `MAKOLA_UPTIME_ROOTS` or `--root` |
| `pnpm test:deployed` | The host checks against a deployment (`MAKOLA_E2E_ROOT=staging.makolamarketplace.com MAKOLA_E2E_SCHEME=https`) |

Schema changes go in new files in `supabase/migrations/` only; run `pnpm db:types` and `pnpm db:snapshot` afterwards. From 0160 on, a migration must keep the previous release working (ADR-144). The database and the shop server have their own notes: [supabase/README.md](supabase/README.md) and [infra/site/README.md](infra/site/README.md).

## Documentation

| | |
|---|---|
| [PROJECT_MASTER.md](docs/PROJECT_MASTER.md) | Objectives, scope, requirements, acceptance criteria (authoritative) |
| [ADMIN_QUICKSTART.md](docs/ADMIN_QUICKSTART.md) | Set up the back office and add a first product (one page) |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System structure, hostname routing, backend, deployment |
| [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | Schema, ER diagrams, order lifecycle, RLS |
| [SECURITY_AND_PERMISSIONS.md](docs/SECURITY_AND_PERMISSIONS.md) | Roles, permissions, sessions, cookies, CORS |
| [FUNCTIONAL_REQUIREMENTS.md](docs/FUNCTIONAL_REQUIREMENTS.md) | Features per actor, with release targets |
| [UI_UX_DESIGN_SYSTEM.md](docs/UI_UX_DESIGN_SYSTEM.md) | Design specifications and tokens for every app |
| [BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md](docs/BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md) | Stock, suppliers, purchasing and the back-office modules |
| [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](docs/LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md) | Displays, device pairing, print jobs and routing, Local Bridge, outage policy |
| [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](docs/OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) | The shop server and cloud sync (Phase L) |
| [DOMAIN_AND_ENVIRONMENT_SETUP.md](docs/DOMAIN_AND_ENVIRONMENT_SETUP.md) | Local subdomains, env vars, DNS, HTTPS, Supabase redirects; the deployment guide (§7) |
| [LAUNCH_READINESS.md](docs/LAUNCH_READINESS.md) | Launch gates, backups, rollback, privacy, outage fallback, the go / no-go list |
| [LAUNCH_DAY.md](docs/LAUNCH_DAY.md) | The one-page launch-day checklist |
| [IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Milestones and launch gates |
| [DECISIONS.md](docs/DECISIONS.md) | Architectural decision record (ADR-001 to ADR-146) |
| [KNOWN_ISSUES_AND_RISKS.md](docs/KNOWN_ISSUES_AND_RISKS.md) | Owner questions, risks, the audit backlog |
| [security/](docs/security/) | Penetration test reports (2026-12-24) |

## Reference projects

`../makolalandingpage` and `../makola` are **read-only design references**. This project does not import, link or depend on them. See ADR-001.
