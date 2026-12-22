# Business Operations and Procurement Architecture

> Status: **Placeholder, created 2026-12-20.** The owner's offline-first brief asked for this document to be updated, but no business-operations specification exists in this project yet. This file holds only the rules that the approved offline-first architecture (ADR-044 to ADR-046) imposes on these modules, and the staff-identity rules (ADR-047) they use. Their functional design is open: see Q-33 in [KNOWN_ISSUES_AND_RISKS.md](KNOWN_ISSUES_AND_RISKS.md).
>
> Related: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §5.6 and §9, [DATABASE_DESIGN.md §9](DATABASE_DESIGN.md#9-inventory) (inventory ledger, ADR-022).

## 1. Scope (to be specified)

These modules are named in the owner's brief but not yet designed:

| Module | Already in the platform | Not yet specified |
|---|---|---|
| Suppliers | `suppliers` reserved for Phase 5 (DATABASE_DESIGN §9) | Fields, approval, multiple contacts, terms |
| Purchase requisitions and purchase orders | — | Entire module: lines, approval rules, budgets, sending to suppliers |
| Goods receiving | `receipt` movements in the inventory ledger | Receiving against a PO, partial receipts, discrepancies, costs, documents |
| Inventory: adjustments, transfers, counts | Ledger reasons `adjustment`, `transfer_in`/`out`, `count`, `waste` (ADR-022) | Count sessions, approvals, thresholds, screens |
| Asset management and transfers | — | Entire module |
| Maintenance requests and work orders | — | Entire module |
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

- Q-33: provide the business-operations brief (procurement process, approvals, asset register, maintenance workflow). The modules are designed from it, and this file then becomes their specification.
