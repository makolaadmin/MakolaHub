# Displays, tills and printing

The devices in the shop: what is built, the rules they follow, and the design for printing, which is **not built**. Pairing steps: [DOMAIN §9](DOMAIN_AND_ENVIRONMENT_SETUP.md#9-shop-devices). Tables: [DATABASE_DESIGN §11](DATABASE_DESIGN.md#11-devices-kds-screens-and-printing-p2p3). The shop's own server is a different subject: [OFFLINE_FIRST](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md).

## 1. What runs where

| Part | What it is | Status |
|---|---|---|
| Kitchen and Store displays | A web page on any screen, `admin.…/kds` | Built |
| Tills | `pos.` on a paired computer or tablet, with an optional customer screen (ADR-111) | Built |
| Barcode scanner | USB or Bluetooth, in keyboard mode; no set-up (ADR-152) | Built |
| Card machine | Standalone; the cashier records the payment | Not connected, on purpose |
| Local Bridge | A small service that will drive the printers | Not built (§8) |

## 2. Rules

- Displays and the bridge never create, edit or cancel orders, and never take payment.
- Print jobs are made only by the database, inside the order's own transaction, with a `dedupe_key`.
- A job whose result is `unknown` is never reprinted automatically.
- Realtime messages carry no data; the device fetches again (ADR-038).
- Devices hold the publishable key and their own token, never the secret key.

## 3. Network

Every connection goes **out** on port 443; nothing needs an open port or a public address. Displays and tills reach `admin.`, `pos.` and `<project-ref>.supabase.co` (HTTPS and WSS); exempt these from any TLS inspection. Keep shop devices off the guest Wi-Fi. Printers will need fixed addresses, reachable on TCP 9100.

## 4. Live updates

A signal says only "something changed". The screen then fetches its whole board, at most once a second, and every 15 seconds anyway. Each fetch replaces every ticket by its id, so a repeated, late or lost signal cannot duplicate or lose one. Times come from the server, never the device's clock.

## 5. Devices (ADR-027, ADR-056)

- **Pairing:** a manager adds the device in Admin → Devices and gets an 8-character code: one use, 10 minutes, five tries. The device swaps it for a 256-bit token. The database keeps only hashes of both.
- **Token:** in an HttpOnly cookie (`mk-device`) that only the server reads, sent as `x-makola-device-token`, never in a URL. `private.require_device(capability)` checks it on every call and limits it to the device's own outlet or location.
- **Renewal:** a display renews its token every 30 days, or on request from Admin; the old one works for 24 more hours. A till keeps its token until it is revoked.
- **Lost or stolen:** revoke it in Admin → Devices. It stops at its next request. Pair the replacement as a new device.
- **Who:** `devices.manage` for all; Kitchen and Store managers manage their own displays (`displays.manage`). Both need two-step sign-in.
- **A device is not a person.** Staff still sign in at the till; the device only records where it happened.
- Devices shows **Online** if the device was seen in the last 90 seconds.

## 6. Outages (ADR-039)

| Failure | What happens |
|---|---|
| Internet down at the shop | The till keeps its cart but cannot submit. Displays keep the last tickets, with actions off. Staff follow the [paper plan](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039) |
| Connection returns | The display fetches the full board and says how many orders arrived. Taps made offline are never saved up |
| Live updates down, internet up | Nothing to do: the 15-second refresh carries on |
| Two screens tap one ticket | One wins; the other refreshes |

A router with mobile (LTE/5G) failover prevents most of this (Q-20).

## 7. Kitchen and Store displays (ADR-028, ADR-095)

- **What it shows:** its own outlet's part of every order, from online, till and phone. In a mixed order each screen sees only its part; the Store's ticket also says how far the Kitchen is.
- **Columns:** Kitchen: Pending, Preparing, Ready. Store: New, Packing, Packed, with a saved tick for each line. Scheduled orders show for today and the next three days.
- **On a ticket:** number, channel, first name and initial, items with options and notes, times, and paid or unpaid. **Never** phone, email, address or amounts.
- **When it appears:** an online card order only once it is paid. A cancelled ticket stays 2 minutes, then 30 minutes in history.
- **Actions:** each tap sends the ticket's version, so an old screen cannot undo newer work (`MAKOLA_STALE`). Ready can be undone for 5 minutes. Handing over needs the screen's permission and, where the outlet requires it, payment.
- **Settings:** Admin → Devices. Sound, upcoming orders and the amber and red minutes apply to the whole outlet; layout, direction, full screen and kiosk to one screen. A display-only screen cannot tap.
- **Setup:** "Tap to start" unlocks the chime. Keeping the screen awake needs HTTPS. After a release, reload each screen: it does not reload itself.
- **Code:** `private.kds_board`, `api.kds_transition`, `api.kds_start`, `api.kds_pick`, `apps/web/src/components/kds`.

## 8. Printing: the design, not built (ADR-029, ADR-030)

Today `private.route_print_jobs` is an empty stub. **Write no bridge code until §9 is done.**

1. An order, status change or payment matches **print routes** (document, trigger, division, station, channel, method, till). Each match makes one job in the same transaction, holding a finished document that never changes.
2. The **bridge**, a Windows service in Node and TypeScript (`apps/bridge`), claims jobs for its own printers: on a signal, and every 10 seconds. It pairs like any device.
3. It reports `printing`, sends the bytes, then reports `printed`. A local SQLite journal stops a second print if that report is lost.

| Situation | Result |
|---|---|
| Lease (60 s) ends before `printing` | Back to `queued`; nothing was printed |
| Lease (120 s) ends during `printing` | `unknown`: staff choose Reprint or Mark as printed |
| Printer offline or out of paper | Retry after 5, 15, 30 and 60 s, then every 2 min, up to 10 times. After 2 failures use the fallback printer, but never once `printing` was reported |
| Too old | `expired`: kitchen tickets after 2 hours, receipts after 15 minutes. Staff may print them by hand |
| Reprint | A new job marked REPRINT, with a reason, in the audit log |

- **Printers:** ESC/POS over raw TCP 9100 (best for the kitchen), or USB through the Windows spooler. The server and the bridge both refuse a printer address outside the private network.
- **Documents:** a kitchen ticket has no prices or contact details. A receipt has at most the card brand and last 4 digits.
- **Bridge security:** token encrypted with Windows DPAPI, its own low-privilege account, signed installer, status page on `127.0.0.1` only, no names or phones in logs.
- **Functions to add:** `api.bridge_claim_jobs`, `api.bridge_report_job`, `api.device_heartbeat` (every 30 s, with printer state), `api.request_print`, `api.reprint`, `api.test_print`.
- **Default routes:** kitchen ticket on accept, receipt on payment (Q-18).

## 9. Before printing is built

**The owner decides:** approve ADR-029 (Q-24); printer models, connections and the PC (Q-15); the triggers (Q-18).

**The spike** (3 to 4 days on the real hardware) must pass:

| # | Test | Pass |
|---|---|---|
| S-1 | Network printer | 100 tickets; paper-out and cover-open detected |
| S-2 | USB printer from a service | Prints with nobody signed in to Windows |
| S-3 | `node:sqlite` journal | 10,000 writes; survives a forced kill |
| S-4 | DPAPI token | Survives a reboot; another user cannot read it |
| S-5 | Service (WinSW) | Starts at boot, restarts after a crash, stops cleanly |
| S-6 | Live updates at the shop | Under 1.5 s to claim; recovers from a 5-minute outage |
| S-7 | Code signing | Installs with no "unknown publisher" warning |

If S-2 or S-4 fails, write the same bridge in .NET.

**Before going live (gate G-9):** 500 jobs with injected failures give 0 automatic duplicates and 0 lost jobs. Also test: killed mid-print gives `unknown`; network lost after printing gives no reprint; two bridges never claim one job.

## 10. Later hardware

Cash drawer: opened by the receipt printer. Labels: a bridge adapter. Scales: undecided; weights are typed today. Card terminals: through the provider's cloud, never the bridge. Printers that poll the cloud themselves (Star, Epson) fit the same print jobs.

The full original specification, with function inputs and the document format: `git show 3a3b809:docs/LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md`.
