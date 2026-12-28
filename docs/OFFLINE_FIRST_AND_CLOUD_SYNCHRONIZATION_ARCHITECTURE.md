# The shop server and cloud sync

A small server in the shop that lets the till, displays and back office keep working when the internet or the cloud is down (Phase L).

> **The software is built and on trial (ADR-133, ADR-157). The hardware checks and the pilot are open.** Until the pilot (L6) passes, ADR-039 applies: the shop uses the [paper plan](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039) in an outage, and nobody is told that Makola works offline.

Install, pair, update, restore: [SHOP_SERVER_SETUP.md](SHOP_SERVER_SETUP.md). Decisions: ADR-044 to ADR-046, simplified by ADR-133, finished by ADR-157. Displays and printing: [LOCAL_HARDWARE](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md).

## 1. How it works

```
till · displays · back office  ──shop network──▶  shop server  ◀──out on 443, every 5 s──▶  cloud
                                                  own database                              customers, online orders,
                                                  same app and migrations                   catalogue, staff, reports
```

- Staff apps in the shop **always** use the shop server, online or not. There is no offline mode to switch on, and they never fall back to the cloud: two writers would conflict.
- Every row has **one owner** that may change it, the cloud or one shop.
- What happened in the shop is a fact. The cloud records it and flags a problem such as an oversell; it does not undo it.

## 2. Is it worth it?

It buys continuity, not savings. A router with mobile failover (about $300, then $20 to $50 a month) covers most outages and is recommended either way (Q-20). The server adds about $1,500 to $3,000 once, with the spare, and $170 to $750 a month, mostly 2 to 5 hours of upkeep. Planning estimates, December 2026.

## 3. The server

A Linux mini PC (16 GB RAM, 512 GB encrypted SSD, wired, on a UPS) and an identical spare on the shelf. It runs self-hosted Supabase with the **same migrations** as the cloud, the staff apps (built with `MAKOLA_DEPLOYMENT=site`), the sync agent (`apps/sync`), Caddy in front of them, and an hourly encrypted backup.

## 4. What runs where

| App | Runs on |
|---|---|
| Main site, `kitchen.`, `store.` | Cloud only |
| `pos.` and the displays | The shop server, once the shop goes live on it |
| `admin.` | Both: the shop server for daily work there, the online Admin for everything the cloud owns |

## 5. Who owns what

| Owner | Data |
|---|---|
| Cloud | Catalogue, prices, tax, hours and outlet settings, staff and roles, customers, promotions, suppliers, online card payments |
| Shop | Till orders and counter payments, stock movements, sold-out switches, devices and displays, manager approvals, its own audit log |
| Handed over | An online order goes to the shop **whole**, as soon as it is placed or released. Its card payments stay with the cloud |

- `owner_site_id` is empty for the cloud. The rule for each table is in `sync.ownership_rules`; triggers refuse anyone else with `MAKOLA_NOT_OWNER`. What the shop may not change is changed in the online Admin.
- **One side can ask the other** (ADR-157). Online Admin asks the shop to change an order it holds; a customer's cancellation goes the same way; the shop asks for a pause of its online orders. The owner does it in the name of the person who asked, and answers (`site_requests`, `site_request_results`). The shop ignores a request older than 10 minutes.
- Ids are UUIDv7. Order numbers never clash: the shop uses 1001 to 4999, the cloud 5001 to 8999 (busier days continue at 10001 and 50001).
- A customer added at the till goes up, becomes the cloud's, and comes back down.
- A shop works only for its own location.

## 6. When something is down

| Down | Still works | Stops |
|---|---|---|
| Internet or cloud | Till with cash, displays, stock, staff sign-in | Online orders for this shop: the cloud pauses them after **2 minutes** without contact. Online card payments and refunds, catalogue, price and staff changes. Customer emails wait |
| No contact for **72 hours** | Selling, cooking, receiving, counting | What needs two-step sign-in: refunds, settings, stock corrections, cancelling an accepted order. The light says "Limited" |
| Shop server | Online browsing | The shop's staff apps. Use the paper plan, then the spare |

No offline card payment is promised: use cash, or a standalone terminal with its own connection (Q-30).

## 7. Backups and recovery

An `age`-encrypted dump every hour (48 hourly and 14 daily kept; the key stays off the server). To recover, restore the dump on the spare, or pair a new server and copy everything back from the cloud; only changes never uploaded are lost. **Sync is not a backup.** Steps: [SHOP_SERVER_SETUP §6](SHOP_SERVER_SETUP.md#6-look-after-it).

## 8. The sync engine

Each round is upload, download, then staff accounts. It repeats every 5 seconds. If the cloud cannot be reached, it waits from 2 seconds up to 5 minutes between tries, and never gives up.

- **Up:** a trigger writes each change to `sync.outbox` in the same transaction. The agent sends up to 200, in order, to `api.sync_ingest`:

  | Answer | Meaning |
  |---|---|
  | `applied`, `duplicate` | Done; sending twice is harmless |
  | `deferred` | Its parent is not there yet: stop and send again |
  | `rejected` | Kept in `sync.failures`, never dropped. Fix the cause, then **Send again** in Admin → Devices |

- **Down:** a trigger logs each cloud change the shop needs in `sync.change_log`. The agent pulls with `api.sync_pull` and saves its place in the same transaction, so a crash neither skips nor repeats a row. `sync.after_apply` then updates stock levels, displays and payment status, and carries out requests.
- **Files:** after the rows, the agent copies the catalogue's pictures down and sends invoices and asset files up (`apps/sync/src/files.ts`). A failure never holds up a sale.
- **To check:** the cloud flags an oversell, a sale at an old price, and work by someone whose access had ended (`review_flags`; Admin → Devices → Shop server).
- **First copy:** `sync.seed_site` puts everything the shop needs in that log; `makola-sync init` pulls it.
- **The light in the top bar:** Synced; Catching up; Sync needs a look; No internet (no contact for 2 minutes).

**When you change the schema:** give a new synced table a row in `sync.ownership_rules`; end any migration that adds a trigger to a synced table with `select sync.guard_triggers();`; update the cloud first, then each shop server.

## 9. Stock

Only **movements** are copied, never quantities. Each side works out its levels from the same list, and mistakes are corrected with another movement. An online sale in the 2 minutes before the pause can oversell; it is flagged for staff to sort out (R-146).

## 10. Network and names

- Connections only go out. The server accepts port 443 from the staff network and nothing from the internet; its database ports stay closed.
- The shop's addresses, `admin.<site>.<ops-domain>`, `pos.<site>.<ops-domain>` and `data.<site>.<ops-domain>`, use a **separate domain** (Q-32), so the customer cookie never reaches the server. The shop's own DNS answers for them; there are no public records.
- Caddy answers on 443. `data.` passes only pictures, realtime signals and signed links to private files; the database's API cannot be reached from the shop's network.
- Certificates come from Let's Encrypt by DNS-01 (Cloudflare), so nothing has to be reachable from outside.

## 11. Displays, tills and printing

Devices paired online must be paired again on the shop server. When the print bridge is built it will talk to the shop server, so printing will not need the internet.

## 12. Try it locally

`node scripts/site-dev.mjs start` runs a second database as the shop; `register` prints a pairing code; `web` serves the staff apps at `admin.bellfort.localtest.me:3100`. `scripts/site-dev-soak.mjs` is the stress test.

## 13. Security and staff sign-in

- The server is a paired device (`site_server`) with its own token. It can call only `api.sync_*`, for its own location, and **never** holds the cloud's secret key. Its own local secret key never leaves it.
- The cloud checks every upload: the hash, the table, the location, and that the shop owns the row already stored (ADR-137).
- Staff use the same username, password and authenticator. Only active staff of that location are copied, never platform admins or reset tokens. Passwords and authenticators are changed online only (R-142).

**If the server is lost or stolen:**

1. Cut it off: online Admin → Devices → Shop server → **Stop**. Stop is refused while the server holds open orders; then run this in the cloud's SQL Editor: `update public.sites set status = 'suspended' where code = '<site>';`
2. Reset the passwords and two-step sign-in of the shop's staff, because their accounts were copied to it.
3. Replace the backup key and the certificates.
4. Set up the spare (§7) and pair the displays and tills again.

## 14. What is left

| Step | Status |
|---|---|
| L1 hardware | Open: power cut, DNS and certificates, printing and restore on the mini PC |
| G-11 sync stress test | Passed 2026-12-25: nothing lost or duplicated |
| G-12 restore | Open: restore on new hardware; both sides agree and no order number is reused |
| G-13 72 hours offline | Open: sell, cook, receive and count for 72 hours; on return, all synced within 15 minutes |
| L6 pilot | Open: a week beside the online till, then switch over; the owner signs off |

- **The code is done** (ADR-157, 2026-12-27). The print bridge comes later (ADR-029).
- **The owner decides:** who looks after the server (Q-28), the card terminal (Q-30), remote support (Q-31), the separate domain (Q-32).

The original proposal, with the options and costs in full: `git show 3a3b809:docs/OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md`.
