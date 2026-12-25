# Business Operations and Procurement Architecture

> Status: **Placeholder, created 2026-12-20; assets and maintenance specified 2026-12-23 (ADR-108, §3).** The owner's offline-first brief asked for this document to be updated, but no specification exists yet for procurement, receiving and counts. This file holds only the rules that the approved offline-first architecture (ADR-044 to ADR-046) imposes on these modules, and the staff-identity rules (ADR-047) they use. Their functional design is open: see Q-33 in [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md).
>
> Related: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §5.6 and §9, [DATABASE_DESIGN.md §9](DATABASE_DESIGN.md#9-inventory) (inventory ledger, ADR-022).

## 1. Scope (to be specified)

These modules are named in the owner's brief but not yet designed:

| Module | Already in the platform | Not yet specified |
|---|---|---|
| Suppliers | `suppliers` (name, contact person, phone, email, account number, notes, on/off; cloud-owned), built for assets in 0097 (ADR-108); the business's one list, under Inventory, since 0106 (ADR-110) | Approval, multiple contacts, terms, provisional suppliers |
| Purchase requisitions and purchase orders | Small, optional orders to one supplier for one outlet, printed or copied (0126, ADR-115) | Requisitions, approval rules, budgets, sending to suppliers |
| Goods receiving | `receipt` movements in the inventory ledger, each with its supplier (0106, ADR-110); a whole delivery with its scanned invoice, costs and recorded payments (0111, ADR-112), against a purchase order and in parts (0126, ADR-115) | One delivery for several orders, credits |
| Inventory: adjustments, transfers, counts | Ledger reasons `adjustment`, `transfer_in`/`out`, `count`, `waste` (ADR-022); transfers between the Kitchen and the Store of one location, at once and undone in one step (0128, ADR-119) | Transfers between locations, count sessions, approvals |
| Asset management and transfers | **Specified and being built: ADR-108, §3.** A1 (the register, moves, splits, retirements, photos and papers) built in 0097, A2 (service) in 0098, A3 (labels and room checks, ADR-128) in 0136 | The A3 iPhone test (R-137); A4 import and reports |
| Maintenance | **Built 2026-12-24 (ADR-108 §12, A2, 0098):** service plans and a log of repairs and services, with the Maintenance page, inside `admin.assets`. No problem reports or work orders (owner, 2026-12-23) | — |
| Operational reporting and documents | Order reports (M3.4) | Operations reports, attachments (invoices, delivery notes) |

## 2. Rules these modules must follow

1. **Ownership** (ADR-045):
   - records raised at a location are **site-owned** and written only by that location's Local Operations Server;
   - business-wide master data (suppliers, asset categories, maintenance types, approval policies) is **cloud-owned**;
   - remote actions on site records, such as approving a purchase order from home, are **requests** that the site applies.
2. **Offline creation.** Every site-owned record can be created and updated at the location without the internet. A supplier first used during an outage is entered as a **provisional** supplier, which the cloud confirms or merges later.
3. **Stock changes are movements** (ADR-046):
   - goods receipts, adjustments, counts and transfers write `inventory_movements`;
   - quantities are never edited directly;
   - a transfer between locations is a pair of linked facts, with "in transit" in between.
4. **No hard deletes.** Records are voided or reversed with a reason, so the cloud replica and the backups stay consistent.
5. **One event per change.** Each mutation runs in a `private.*` function that also writes its outbox event in the same transaction.
6. **Documents** (photos of delivery notes, invoices): stored on the LOS first, uploaded to cloud storage when online. The record shows "file not yet uploaded" until then.
7. **Workspaces and permissions.** Each module is a workspace under `admin.` (`admin.procurement`, `admin.receiving`, `admin.assets`, `admin.maintenance`; ADR-047, SECURITY §12.2), not a subdomain. It needs `admin.access` plus new permission keys per module, outlet- or location-scoped (ADR-012, ADR-036), enforced in SQL on both sides. Privileged keys (approving purchase orders above a limit, writing off assets, large adjustments) follow the credential-freshness rule in OFFLINE_FIRST §13.4.

## 3. Open questions

- Q-33: provide the business-operations brief (procurement process, approvals). The asset register and maintenance were decided with the owner on 2026-12-23 (ADR-108). The modules are designed from it, and this file then becomes their specification.

## 4. Assets and maintenance (ADR-108)

The full decision is ADR-108; the schema is [DATABASE_DESIGN.md §19](DATABASE_DESIGN.md#19-assets-and-maintenance-adr-108-built-in-0097), the permissions [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md) (`assets.*`) and the screens [UI_UX_DESIGN_SYSTEM.md §4.7a](UI_UX_DESIGN_SYSTEM.md). How it meets the rules in §2:

| Rule | How the asset module follows it |
|---|---|
| 1. Ownership | Places, categories and suppliers are cloud-owned (`assert_cloud_owner`). Assets, moves, plans, repairs, room checks and papers are site-owned (`owner_site_id`, `origin`, `assert_owner`). |
| 2. Offline creation | Not yet: like every module, it runs in the cloud until Phase L. The ids are UUIDv7 and the tables carry the ownership columns, so nothing changes in the schema when sites arrive. Tags come from one sequence today; per-site tag ranges are a Phase L question (R-108). |
| 3. Stock changes are movements | Assets are not stock. Their equivalent: the only way to change where an asset is, is a move, written to the append-only `asset_moves`. A group's quantity only grows by editing; fewer pieces are a retirement. |
| 4. No hard deletes | The module's site tables refuse `DELETE`; moves and scans also refuse updates. Retiring, switching off and taking a paper off all keep the row and ask for a reason. |
| 5. One event per change | Every write is one `api.*` function and one transaction that also writes its `audit_logs` row. No module writes `sync.outbox` events yet (the engine is Phase L, ADR-076). When it does, these functions are where the events are written. |
| 6. Documents | Photos and papers go to the private bucket `asset-files` today. Storing them on the site first is Phase L. |
| 7. Workspaces and permissions | One workspace, `admin.assets`, holds both assets and maintenance (no separate `admin.maintenance`). Keys `assets.view`, `.edit`, `.move`, `.check`, `.costs` and `.retire`, location-scoped. Retiring needs a fresh authenticator code; costs are a sensitive key. |
