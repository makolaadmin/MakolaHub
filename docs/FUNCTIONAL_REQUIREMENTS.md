# Functional Requirements

> Status: **Phase 0 specification, version 2** (2026-12-19, after the architecture review and the owner's decisions). IDs are stable and referenced by the roadmap and tests.
>
> **Source** column:
> - **B** = owner brief or owner decision (confirmed requirement);
> - **R** = carried over from the reference app's proven behaviour;
> - **A** = team recommendation (an assumption until the owner confirms).
>
> **Release** column:
> - **K1** = first usable Kitchen release (end of Phase 3);
> - **P1** = POS ordering foundation (Phase 2);
> - **3b** = immediately after K1 (hardware printing, unless Q-16 makes it K1);
> - later phases as noted.

## 1. Actors

| Actor | App | Description |
|---|---|---|
| Visitor | landing, kitchen | Anyone, not signed in |
| Customer | kitchen (later store) | Signed-in or guest purchaser. One account and one sign-in for every customer site (ADR-040). |
| Cashier | pos | Takes orders for customers at the counter or by phone |
| POS supervisor | pos | A cashier plus overrides, voids and whole-order visibility |
| Kitchen staff | admin./kitchen, KDS | Cooks and counter staff who work Kitchen orders and availability |
| Kitchen manager | admin./kitchen | Manages the Kitchen catalogue, prices, settings, staff and reports |
| Location manager | admin. | Devices, printers, print routes and whole-order visibility for a location |
| Platform administrator | all | Owner-level control over divisions, locations, tax, roles and platform settings |
| KDS display (device) | admin./kds | A paired kitchen screen; acts only through device capabilities |
| Local Bridge (device) | — | The paired print service at the location (ADR-029, proposed) |

Staff use **separate staff accounts** (username + password) that are never valid on customer sites, and the reverse (ADR-040).

## 2. Landing page (`makolamarketplace.com`)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-L-01 | Reproduce the reference landing page's layout, content (as-is, including card labels), typography, colours, images, video hero, animations, sticky/condensing/tucking header, filters, search, toast and responsive behaviour ([UI_UX §2](UI_UX_DESIGN_SYSTEM.md)) | B | Phase 1 |
| FR-L-02 | Open-status indicator computed in America/Chicago from the documented hours | B (as-is) | Phase 1 |
| FR-L-03 | "Our Restaurant" links to the Kitchen app through `getAppUrl("kitchen")` | B (ADR-018 accepted) | Phase 1 |
| FR-L-04 | "Groceries" links to the Store app (`getAppUrl("store")`). Owner decision 2026-12-20: it links there now, and shows the Store holding page in production until M5.7 | A | Phase 1 (done 2026-12-20) |
| FR-L-05 | Opening hours and phone number shown on the landing page come from the database (outlet hours) instead of hard-coded copy | A | Phase 3 (optional) |
| FR-L-06 | Lighthouse ≥ 90 for performance, accessibility and best practices on mobile, with no visual change | A | Phase 1 |
| FR-L-07 | The hero video loads on case-sensitive hosting and plays in Chrome, Edge, Firefox and Safari. All media files have lowercase names in `apps/web/public/media/landing/`. The HEVC original is transcoded to H.264 MP4 and VP9 WebM (UI_UX §2.6). **Verified locally 2026-12-19:** plays in Chrome, Edge, Firefox and Playwright WebKit. Safari (macOS, iOS) and Linux hosting are still to be checked (M1.6, M1.9). | B | Phase 1 (M1.6) |
| FR-L-08 | The admin changes the landing page's words, pictures, links, categories, order and what is on or off in Admin → Administration → Landing page, without code. **Built 2026-12-27 (ADR-149).** | A (owner) | Phase 5 |

## 3. Customer features (Kitchen storefront, reference storefront style, ADR-041)

### 3.1 Browse
| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-C-01 | View active Kitchen offerings grouped by Kitchen categories, with images, names and **Kitchen** prices ("from $X" for multi-variant items), in the reference storefront layout (banner, category chips, horizontal section rows, dish cards) | B/R | K1 |
| FR-C-02 | Browse by category (sidebar rail and chips); search by name **Since ADR-105:** the search is the marketplace header's, over dishes and groceries. | B/R | K1 |
| FR-C-03 | Unavailable ("86'd") items are shown with "Sold out" and cannot be added; hidden and draft items are not shown | B/R | K1 |
| FR-C-04 | Show the Kitchen's open/closed status ("Open until 9 PM" / "Closed · opens 9 AM"), and at checkout when ordering is paused or past the last-order cutoff (no notice on the menus: owner, 2026-12-27) | R | K1 |
| FR-C-05 | Product detail dialog: photo, description, variants (sizes), modifier groups with required/optional rules and min/max, special instructions (≤ 240 characters), quantity (1–99), and an "Add to Cart · $total" action | B/R | K1 |
| FR-C-06 | Delivery/Pickup switch in the header when both are enabled; plain text when only one is | R | K1 |

### 3.2 Cart and checkout
| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-C-10 | Add, edit, re-configure and remove cart lines. The same item with different options is a separate line. An "Added to your cart" card confirms additions. | B/R | K1 |
| FR-C-11 | The cart persists on the device across reloads. It holds no prices; totals always come from `api.quote_cart`. | B | K1 |
| FR-C-12 | The full-page cart shows subtotal, discounts, tax, delivery fee (when applicable) and total, all computed by the server **Since ADR-105:** the cart is the header's panel on every customer site; the checkout shows the full totals. | B/R | K1 |
| FR-C-13 | Lines that become unavailable or change price are flagged in the cart and at checkout. The customer must remove them, or acknowledge the change, before placing the order. | R | K1 |
| FR-C-14 | Fulfillment: **pickup**, ASAP or scheduled within opening hours. Scheduled orders are held and reach the Kitchen at the release time (ADR-026). | B | K1 |
| FR-C-15 | Fulfillment: **delivery**, with an address, a delivery fee and minimum, and free delivery above a threshold. Settings come from the Kitchen outlet. | B/R | K1 if the owner confirms delivery operations (Q-03); otherwise Phase 3+ |
| FR-C-16 | Checkout as a guest (name, phone, email) or signed in (details prefilled, saved addresses) | B/R | K1 |
| FR-C-17 | Checkout cards (a pickup/delivery switch, pickup or delivery details, your details with the guest or signed-in choice, tip for delivery, payment, your order) and a sticky totals card; **Place Order** shows the total | B/R | K1 |
| FR-C-18 | Place Order is idempotent. Double clicks and retries after a network error never create two orders. | B | K1 |
| FR-C-19 | If the server total differs from the displayed total, the customer sees "Prices changed" with the new total and must confirm | R | K1 |
| FR-C-20 | Payment: **Pay at pickup** (default at launch). Checkout shows two options only: Pay at pickup, and Pay now when the outlet has card payment on (FR-C-21); otherwise Pay online is shown as "Soon". An order is marked paid only when staff record the payment or, later, when the provider confirms it. Uncollected pickup orders are cancelled after the outlet's collection deadline (ADR-052) | R | K1 |
| FR-C-21 | Payment: online card payment through Stripe (cards, Apple Pay, Google Pay). The order is **held** and released to the Kitchen only after payment succeeds (ADR-026). **Built 2026-12-21 (M3.6, ADR-074)** in Stripe test mode and off per outlet: Pay now from $0.50, a time to pay (default 30 minutes), retry after a decline, automatic refund of a late payment, a full refund from the order page. | B/R | Phase 3 (live after owner go-live approval, Q-02) |
| FR-C-22 | Optional tip on delivery orders, as a percentage selection | R | With FR-C-15 |
| FR-C-23 | Promo code entry. **Built 2026-12-22 (M3.5, ADR-079)** at checkout and at the till: one code or points per order; a code never combines with offers, and the order keeps whichever saves more | R | Phase 3 (built before the launch) |

### 3.3 After ordering
| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-C-30 | Confirmation screen with the order number (display number, plus `order_ref` for support), items, total, payment status and estimated ready time | B | K1 |
| FR-C-31 | Confirmation email with a tracking link (token-based, works for guests) | B/R | K1 |
| FR-C-32 | Tracking page shows status (Scheduled → Placed → Accepted → Preparing → Ready → Completed / Cancelled) per group and refreshes automatically | B | K1 |
| FR-C-33 | "Ready for pickup" email, sent 60 s after Ready and withdrawn if staff undo it | R/A | K1 |
| FR-C-34 | Cancel own order while it is still pending or scheduled and unpaid | A | K1 |
| FR-C-35 | Add items to a recent order by placing an add-on order linked to it, while the original is not yet ready. **Built 2026-12-22 (M3.7, ADR-080) at the till only** (Orders → Add items); online customers place a new order (Q-19) | A (ADR-034, ADR-080) | Built (M3.7) |

### 3.4 Account and sidebar (reference account panel, owner decision 3)
| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-C-40 | Sign up, sign in, sign out, password reset and email confirmation, with **one customer sign-in shared by the Kitchen and Store sites** (ADR-040) | B | K1 |
| FR-C-41 | Order history and order detail; reorder (adds still-available items at current prices) | R | K1 (reorder Phase 3) |
| FR-C-42 | Manage profile (first name, last name, phone; change email; change password) and saved delivery addresses | B/R | K1 |
| FR-C-43 | Guest orders placed with the same verified email are linked to a newly created account (built: ADR-072, on email confirmation; later guest orders with that email join at once) | R | Phase 3 |
| FR-C-44 | **Favourites:** save dishes with the heart on cards; a Favourites page. Guests see a "Sign in to save favourites" prompt. | B (owner decision 3) | K1 |
| FR-C-45 | **Rewards:** shown in the sidebar and account only once a rewards programme is defined; hidden until then. **Built 2026-12-22 (M3.5, ADR-079; Q-23 answered):** signed-in customers earn points on handed-over orders and use them for money off; the account shows **Your points** while the Kitchen's programme is on; points reset after 12 months without an order. The sidebar entry stays hidden | B/A (Q-23) | Built before the launch |
| FR-C-46 | **Sidebar** as in the reference storefront: MENU heading, Home, categories, divider, Orders, Favourites, Account, open-status line. Collapsed icon rail on tablets; bottom tab bar (Home, Search, Cart, Account) on phones. | B | K1 |
| FR-C-47 | **Account panel** opened from the sidebar or tab bar: a profile card that shows the **signed-in customer's name**, or for guests "Sign in or create an account. You can always check out as a guest."; links Menu, Orders, Favourites, (Rewards when live), the delivery/pickup switch, and **Sign out** when signed in **Since ADR-105:** the header's account menu, as on the marketplace and the Store. | B (corrects the reference, which always showed the guest prompt) | K1 |
| FR-C-48 | Account area (`/account`): left rail with "Signed in as", Overview, Orders, Favourites, (Rewards), Profile, Sign out. Overview shows a greeting, recent orders and tiles. | B/R | K1 |

## 4. Cashier features (POS, `pos.`)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-P-01 | Staff sign-in on `pos.` with **username + password** (the employee's one staff account, ADR-047), or arrival from another staff application without a new sign-in. Only users with `pos.access` get in; others see a clear "not available for your role" message. | B (ADR-013, ADR-047) | P1 |
| FR-P-02 | Unified catalogue across **every outlet the cashier may sell for**, with a division filter (All / Kitchen / Store), category rail, search, and "Popular" and "Deals" quick filters | B | P1 |
| FR-P-03 | Each tile shows the product name and its division's price; no division badge (owner request, 2026-12-22). A product sold by two divisions appears once per division. | B | P1 |
| FR-P-04 | When the division context is ambiguous, the cashier must choose the division; the POS never chooses silently | B | P1 |
| FR-P-05 | Tap to add; items with options open the options dialog (variants, modifiers, notes, quantity; weight entry for weighed items, ADR-088) | B/R | P1 |
| FR-P-06 | Cart: adjust quantity, edit options, remove, clear (with confirmation). Lines show the item's photo and are grouped by division, each with its subtotal, where the till sells for both. Totals come from `api.quote_cart`. | B | P1 |
| FR-P-07 | Customer step: walk-in (no customer), find a customer by phone (needs `customers.view`), or create one (needs `customers.create`). Order type is walk-in or phone ("Call-in" on the till). Typed in the row above the menu, with the pickup date and time (up to 14 days ahead); a returning phone number links to its saved customer (owner request, 2026-12-22). On the Checkout side one box finds them by name, phone or email as the cashier types, and nobody found starts a new customer (owner request, 2026-12-27, ADR-151). | B/R | P1 |
| FR-P-08 | Fulfillment per division group, from the outlet's allowed POS methods. Kitchen = pickup (ASAP or scheduled). Store = handed over at the counter for a walk-in (`counter_handover`, created `completed`); on a phone order, a pickup at the same time as the Kitchen's part. A walk-in's Store items are paid for before they leave (ADR-096). Delivery from the POS is Phase 6. | A (ADR-033, ADR-094, ADR-096) | P1 |
| FR-P-09 | Payment at P1: the order is submitted **unpaid** (pay at counter / pay at pickup), and the cashier then **records the payment as collected** (cash or card-present, full amount; `pos.payment.record`). On the **Checkout** side (ADR-096) the sale and its payment are saved together, with the cash received and the change. Since 2026-12-24 (ADR-109) both are paid in the **tender window**, with one or more of cash, card, check, direct pay and EBT SNAP (off until switched on). Card-terminal integration and the cash drawer are Phase 6. | B/R | P1 |
| FR-P-10 | **Submit**, one tap in the cart with no checkout step (owner request, 2026-12-22), creates one order with one fulfillment group per division, through the same order core as online orders | B | P1 |
| FR-P-11 | Confirmation card: display number, group labels (`1042-K`, `1042-S`), customer, payment status, estimated ready time, **New Order** | B/R | P1 |
| FR-P-12 | Order history: the cashier's own orders from today, plus all POS orders today for supervisors; search by number, name or phone. Order detail shows the **whole transaction with each group's live status** (Kitchen: preparing · Store: handed over) and print status. | B | P1 |
| FR-P-13 | Past last-order cutoff (not for groceries handed over at the counter, which are sold at any hour: ADR-158): the cashier must confirm "Kitchen confirmed" (needs `pos.order.override_cutoff`); a cashier without it gets a manager's approval first, then the total and Submit. The override is recorded. | R | P1 |
| FR-P-14 | Works on tablets in landscape (1024–1366 px) as the primary target, and on desktop; usable on phones | B/R | P1 |
| FR-P-15 | Offline banner; building the cart keeps working; sending is disabled until the connection returns (ADR-039) | R | P1 |
| FR-P-16 | Idle lock after 10 minutes; the password is required to continue; session cap 12 h (ADR-013) | B | P1 |
| FR-P-17 | Hold and resume orders. **Built in Checkout (ADR-096):** up to six sales as tabs, in the till's memory (lost on reload). Holding them across reloads stays Phase 6 | R | P1 / Phase 6 |
| FR-P-18 | Record cash (tendered, change) and card-present payments (**built**, ADR-096); split payments, checks with their number and a phone number, direct pay with its app, reference and receipt number, and EBT SNAP for marked groceries without their tax (**built**, ADR-109) | B | P1 |
| FR-P-19 | PIN unlock, cashier switching, register sessions, cash drawer, X/Z reports, refunds, email receipts | B | Phase 6 |
| FR-P-20 | Full Kitchen queue view in the POS. P1 covers live group status in history (FR-P-12). | R | Phase 6 |
| FR-P-21 | **Unpaid list:** today's unpaid POS orders, with record payment, and void for supervisors (`pos.order.void_unpaid`, with a reason). A tab of Orders; its own button was removed (owner request, 2026-12-22) | A (review F-19) | P1 |
| FR-P-22 | **Registered terminal:** the POS works only on tablets paired as POS terminals by a location manager. Orders and payments record the terminal (receipt routing, audit). | A (ADR-031, **proposed**, Q-24) | P1 if approved |
| FR-P-24 | **Checkout side:** a switch Order / Checkout, each with its own cart (ADR-158); scan or search, keypad for cash, quantity and weight, Card and Cash, a change screen, the Order side's sidebar for what has no barcode (owner request, 2026-12-23) | A (ADR-096) | P1 |
| FR-P-25 | **Starting side per till:** Admin → Devices sets whether a till opens on Order or Checkout at each sign-in; cashiers can still switch. The top bar with the switch is the same on both sides (owner request, 2026-12-23) | A (ADR-097) | P1 |
| FR-P-26 | **Customer's screen:** a second window of the till on the monitor facing the customer: a welcome, the items and the total, the shop's Zelle code with the amount to enter, thanks and the change. The code is set by the admin in Settings (owner request, 2026-12-24) | A (ADR-111) | **Built** |
| FR-P-23 | Print or reprint a customer receipt for an order (`print.reprint`), when printing is enabled | B | 3b |

**Status (2026-12-21, M2.7, ADR-058):** FR-P-01…16, FR-P-21 and FR-P-22 are built and covered by pgTAP and the e2e `pos` project. Exceptions: weight entry (FR-P-05) came on 2026-12-22 (ADR-088); FR-P-12 shows no print status until printing exists; manager approval for voids and overrides (FR-ID-08) comes with M2.8. *(Built 2026-12-21, ADR-062: a manager approves at the till with username and password.)*

## 5. Kitchen staff features (`admin.makolamarketplace.com/kitchen`)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-S-01 | Order list for Kitchen fulfillment groups from **every channel**: filter by status, today or date range, channel; search; new-order alert (sound optional) | B | K1 |
| FR-S-02 | Order detail: items with options and notes, customer contact, fulfillment, payment status, print status, history timeline. For mixed orders only the Kitchen items and the Kitchen share of the amounts are shown, with a note that other items exist. | B | K1 |
| FR-S-03 | Status actions: Accept → Start preparing → Ready → Completed (picked up / delivered); undo Ready within 5 minutes; cancel a pending group with a reason; "Start now" for a scheduled group | B | K1 |
| FR-S-04 | *Superseded by FR-K-01 to FR-K-16 (Kitchen Display System).* Screens are set up at `/devices` (ADR-059, ADR-091). | — | — |
| FR-S-05 | Toggle item availability (86) instantly from the product list or the staff-mode KDS, optionally until a time | B/R | K1 |
| FR-S-06 | Pause online ordering for N minutes or until reopened | R | K1 |
| FR-S-07 | Mark pay-at-pickup orders as paid when collecting payment (cash or card at the counter). Handover is refused while unpaid if the outlet requires it (Q-22). | R | K1 |
| FR-S-08 | Change a group's pickup time or the contact phone before Ready (audited) | A | K1 |
| FR-S-10 | The Store packs from its own paired display: Store parts only (never a Kitchen dish, and a Kitchen screen never shows groceries), Start packing then Packed, a tick per line that is saved and shown on every Store screen, lines in the shop's category order, a question before Packed when a line is not ticked, and how far a mixed order's Kitchen part is. Store managers add and manage these displays (ADR-095) | B | M5.5 ☑ |
| FR-S-09 | Take a missing item out of an order before handover (some units, or a weighed line whole), with a reason shown to the customer; cancel one part of a mixed order while the rest carries on. The customer owes only for what is left: the amount due drops, a card payment is refunded the difference automatically, and the customer gets one "your order has changed" email. A mixed order has one ready email, one reminder and one collection deadline (ADR-090) | B | M5.4 ☑ |

## 6. Kitchen Display System (ADR-028)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-K-01 | One queue of Kitchen fulfillment groups for the outlet, from **every** order source (Kitchen online, cashier POS, phone, future integrations), each with its channel badge; optional channel filter | B | K1 |
| FR-K-02 | A ticket shows: order number, source/channel, customer (first name and initial), items with quantity, variant and modifiers, special instructions and order note, order creation time and elapsed time, collection/delivery information, payment status (no amounts), and status | B | K1 |
| FR-K-03 | Mixed orders: only the Kitchen items appear, with "Also in this order: Store (n items), handled separately". The Store group keeps its own status. | B | K1 |
| FR-K-04 | Actions: Accept, Start, Ready (bump), Undo within 5 minutes, and Complete (hand over) on screens allowed to, subject to the payment gate | B | K1 |
| FR-K-05 | Concurrent actions from several screens or staff are resolved safely; a stale action shows "Already updated" with the current state | B | K1 |
| FR-K-06 | Updates appear within 2 s typically, and within 15 s at worst; full resynchronisation after reconnection; **never duplicate tickets** | B | K1 |
| FR-K-07 | Disconnection: banner with the last-updated time, actions disabled, timers keep counting; automatic recovery; "n new orders arrived while offline" after recovery | B | K1 |
| FR-K-08 | New-order chime (enabled once by "Tap to start") and visual highlight; configurable per screen | A | K1 |
| FR-K-09 | Late highlighting against the prep estimate (warning at 80%, late at 100%); optional read-only "Upcoming" lane for scheduled orders | A | K1 |
| FR-K-10 | Paired display mode with no staff sign-in (`admin./kds`); the back office sets screens up at `admin./devices` and does not show the board (ADR-059, which retired staff mode) | A | K1 |
| FR-K-11 | Several screens per outlet; per-screen station and channel filters (status stays per group in v1) | B/A | K1 (configuration), stations used when defined |
| FR-K-12 | Reprint the kitchen ticket from a ticket (`kds.reprint`), when printing is enabled | A | 3b |
| FR-K-13 | The KDS cannot create, edit or cancel orders, record payments or change the catalogue | B | K1 |
| FR-K-14 | The screen stays awake (Wake Lock); kiosk setup guidance; reloads itself on a new app version | A | K1 |
| FR-K-15 | Recall list of tickets completed or cancelled in the last 30 minutes (for undo and reprint) | A | K1 |
| FR-K-16 | Cancelled tickets stay visible for 2 minutes with a "CANCELLED" banner | A | K1 |
| FR-K-17 | Add-on orders appear as their own ticket marked "Add-on to 1042". **Built 2026-12-22 (M3.7, ADR-080)**, also on the till and the admin order page | A (ADR-034) | Built (M3.7) |
| FR-K-18 | Day tabs in place of Board / List: Today, Tomorrow and the next two days, each with its open orders; an order already sent to the kitchen is on Today; scheduled orders on their day, without buttons. **Built 2026-12-23 (ADR-103)** | A (owner) | Built |
| FR-K-19 | Automatic status for the Kitchen, one switch in Admin → Ordering: accepted at once, Preparing after 5 minutes, Ready 30 minutes before pickup (ASAP: at the quoted time); customers told Ready at the pickup time; paying at the till marks it collected; not collected an hour after pickup, a manager decides (Collected or Did not come). **Built 2026-12-23 (ADR-103)** | A (owner) | Built |

## 7. Local hardware and printing (ADR-029 proposed, ADR-030)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-HW-01 | Kitchen tickets print automatically on the configured trigger, to printers chosen by division, prep station, channel and fulfillment method | B | 3b (K1 if Q-16) |
| FR-HW-02 | Customer receipts print at the POS terminal's printer when payment is recorded (or per Q-18), and on demand | B | 3b |
| FR-HW-03 | No duplicate automatic prints; reprints are explicit, labelled "REPRINT", permission-checked and audited | B | 3b |
| FR-HW-04 | Print status per group and order (queued, printed, failed, unknown, expired), shown on the KDS, the order detail and the POS; failures alert staff | B | 3b |
| FR-HW-05 | Printer and bridge health on the Devices page (online/offline, paper out, cover open, last seen, version); alerts when a bridge is unseen for more than 90 s or a printer reports an error | B | 3b |
| FR-HW-06 | Fallback printer per route, used when the target fails before printing | B | 3b |
| FR-HW-07 | Device management: add, pair by code, rename, configure capabilities, rotate, revoke; every action audited | B | Phase 2 (KDS), 3b (bridge) |
| FR-HW-08 | Printing works with no browser open | B | 3b |
| FR-HW-09 | Jobs not printed before their expiry are not printed automatically later; staff can print them manually in bulk | A | 3b |
| FR-HW-10 | Test print from the dashboard and from the bridge's local status page | A | 3b |
| FR-HW-11 | Print queue page: retry, reprint, mark as printed (for unknown), cancel, dismiss expired | A | 3b |
| FR-HW-12 | Cash drawer opens on recorded cash payments and on an audited "No sale" | B | Phase 6 |
| FR-HW-13 | Barcode scanners work as keyboard input on the POS. **Built on both sides of the till (ADR-096, ADR-152)**: read wherever the cursor is, with Enter, Tab or nothing after the code; not yet tried with a real scanner | B | Phase 5 |
| FR-HW-14 | Several bridges and printers per location; works for several locations | B | Designed for; used when needed |

## 8. Kitchen manager features (`admin.makolamarketplace.com/kitchen`)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-M-01 | **Create a product from the Kitchen dashboard.** One form creates the global product (identity), its variants, and the Kitchen offering (price per variant, category, tax category, availability, channels, prep settings and station). | B | K1 |
| FR-M-02 | Edit Kitchen offerings: display name, description, images, categories, modifiers, variants, prices (effective now or scheduled), status (draft/active/hidden/archived) | B | K1 |
| FR-M-03 | Offer an **existing** catalogue product in the Kitchen (search the shared catalogue, then create a Kitchen offering with its own price) | B | K1 |
| FR-M-04 | Products offered by more than one division show which divisions offer them. Identity fields are editable only with `catalogue.shared.edit`. | B/A | K1 |
| FR-M-05 | Category management: create, rename, reorder, hide, choose an icon, assign items | B/R | K1 |
| FR-M-06 | Modifier groups and options: create, edit price deltas, min/max, defaults, availability, kitchen names; attach to offerings | B | K1 |
| FR-M-07 | Image upload with crop preview, alt text and reorder; validated and re-encoded on the server | B | K1 |
| FR-M-08 | Price history per offering (who, when, old → new) | A | K1 |
| FR-M-09 | Cancel accepted orders (with reason; MFA) | B | K1 |
| FR-M-10 | Customers: list, search, detail with order history; add notes; block (Phase 3). Built in M3.2 (ADR-072): a block stops online orders only | B | K1 (block Phase 3) |
| FR-M-11 | Staff: invite Kitchen staff and cashiers (username + temporary password), reset passwords, assign Kitchen-scoped roles, suspend; cannot grant Store or platform roles. Owner decision (ADR-073): only the admin manages staff; managers see their staff read-only. Built in M3.3. **Added 2026-12-22 (0061, ADR-081):** the admin can reset an employee's two-step sign-in after a lost phone. **Added 2026-12-22 (0071, ADR-086):** first and last name, contact, work and personal details; only the admin sees the personal ones | B | K1 |
| FR-M-12 | Reports: sales by day, item, channel (online / POS) and outlet, using allocated amounts; average prep time; cancellations; CSV export. Built for the Kitchen in M3.4 (ADR-078): sales counted when handed over, plus payment methods, refunds and sales per cashier. Kitchen and Store added together or one of them, an order with two parts counted once (ADR-093) | B | K1 (basic), Phase 3 (full) |
| FR-M-13 | Settings: hours and special hours, last-order cutoff, pickup/delivery on or off, delivery fee, minimum and free-delivery threshold, prep time estimate, auto-accept, payment-before-handover, prep stations, KDS screens | B/R | K1 |
| FR-M-14 | Audit log view. **Built 2026-12-22 (M3.7, ADR-080) for the admin only**, with the authenticator code: filters by area, person and dates; each entry's before and after | B | Built (M3.7) |
| FR-M-15 | Inventory tracking for selected Kitchen items (e.g. bottled drinks), stock adjustments and receipts. **Built 2026-12-22 (M3.7, ADR-080):** a Stock setting per item (sold out at zero, or keep selling), Stock levels, receive, waste (with a reason), count, a low-stock line; suppliers built 2026-12-24 (ADR-110), and whole deliveries with a scanned invoice, paid later (ADR-112); small, optional purchase orders built 2026-12-24 (ADR-115); transfers between the Kitchen and the Store built 2026-12-24 (ADR-119) | B | Built (M3.7) |
| FR-M-16 | Recipes and ingredient deduction | B | Future |
| FR-M-17 | Promotions: automatic offers, promo codes and up to three banners in each division, the Kitchen's and the Store's in one list (ADR-093); the rewards programme's settings; points on the customer page with manual adjustments. Managers and the admin change them with the authenticator code; Kitchen staff see them (ADR-079) | Owner | Built 2026-12-22 (M3.5) |
| FR-M-18 | Import Store products from a spreadsheet (CSV): one row per pack, with price, barcode, SKU, category, tax and stock; checked first, nothing imported while a row has a problem; products already in the Store skipped. **Built 2026-12-23 (M5.7, ADR-098)** | B | K1 |
| FR-M-19 | **Admin Dashboard**: the business today for whoever opens Admin, each part only for those who may see it: the shops open or closed, sales today, this week and this month against the same time last time, orders today, net sales over 14 days, what needs attention, the five orders next due and the five best sellers; each figure opens the page it comes from. **Built 2026-12-24 (ADR-125).** | A | K1 |
| FR-M-20 | Barcode and product code (PLU) on the product form, for dishes and groceries: a scan fills the barcode, wherever the cursor is; a code in use is refused (ADR-153). **Built** | A | K1 |
| FR-M-21 | **Stock tablet**: a shared tablet employees open with a name and a PIN to receive items, count stock and check rooms. A finished count waits for a manager, or changes the stock at once: a switch in Settings. **Built 2026-12-27 (ADR-156)** | A | K1 |

## 9. Platform administrator and location manager features

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-A-01 | Everything above, for all divisions | B | K1 |
| FR-A-02 | Manage tax categories and rates (effective-dated, per location). **Rates built 2026-12-22 (0060, ADR-081):** Admin → Administration → Settings → Sales tax (moved there by ADR-107), for the admin with the authenticator code: change or confirm a rate; history kept. **Categories built 2026-12-23 (0087, ADR-098):** the admin adds, renames and deletes tax categories; a deleted one is archived and its products move to the category chosen | A | K1 |
| FR-A-03 | Assign platform roles and roles in any division or location; create custom roles. Assignment built in M3.3 (ADR-073); custom roles, and permissions that bring the screen they need, built on 2026-12-22 (ADR-082) | B | K1 |
| FR-A-04 | Activate a division's online ordering (the Store, at Phase 5) and POS selling per outlet | B | Phase 5 (online), P1 (POS per Q-14) |
| FR-A-05 | Platform settings (brand name, support contact); location settings (order prefix, first daily number, registered-terminal requirement). **Settings built 2026-12-23 (ADR-107):** contact and address, sales tax, time zone, registered tills only; the customer sites follow it. The brand name and the order prefix are left out on purpose | A | K1 |
| FR-A-06 | The platform console lives at `admin.makolamarketplace.com/platform` | A (ADR-042) | K1 |
| FR-A-07 | Devices, KDS screens, printers and print routes for a location (`devices.manage`, `print.configure`, MFA) | B | Phase 2 (devices, KDS), 3b (printing) |

## 9a. Staff identity and workspaces (ADR-047, owner brief 2026-12-20)

| ID | Requirement | Src | Release |
|---|---|---|---|
| FR-ID-01 | **One staff account per employee** works in every Makola staff application the employee is authorized for (`admin.` and every management module, `pos.`; later the location's hosts). No duplicate accounts per application | B | P1 (M1.8) |
| FR-ID-02 | Staff sign-in entry points on `admin.` and `pos.`; `kitchen.` and `store.` link to the staff sign-in and never host staff pages (Q-34) | B | P1 (M1.8) |
| FR-ID-03 | After sign-in, **automatic redirection** to the employee's default workspace, otherwise their first application (Admin before POS, ADR-050); a selection screen only when nothing is available yet | B | P1 (M1.8) |
| FR-ID-04 | **Staff Workspace Selector** (since ADR-050: the Admin sidebar for modules and the app switcher for applications): shows only authorized applications and modules, with division and location; marks the default, which only an administrator or manager with `staff.manage` can set (Q-36); shows unavailable workspaces disabled, with a reason (planned module, application unavailable, not available offline) | B | P1 (M1.8) |
| FR-ID-05 | **Switching** between authorized applications from the **Switch app** button (ADR-050), across `admin.` and `pos.`, **without entering credentials again**; one sign-out ends every session of that sign-in | B | P1 (M1.8) |
| FR-ID-06 | Access is decided by permissions from **several roles and individual grants**, scoped by division and location, including application entry (`admin.access`, `pos.access`), module, operational and approval permissions. No single role field decides access | B | P1 (M1.8) |
| FR-ID-07 | Managers activate, suspend and deactivate staff accounts; suspension and deactivation take effect immediately on every application | B | K1 (M3.3) |
| FR-ID-08 | **Manager approval** of a single action on another employee's session (voids, cutoff overrides, cancellations after acceptance, refunds), audited with both names | B | P1 (M2.8) |
| FR-ID-09 | Staff PIN for idle unlock, cashier switching and approvals on registered terminals | B (Q-35) | Phase 6 (M6.1) |
| FR-ID-10 | The same identity, permissions and workspaces work on the Local Operations Server during internet outages, under the offline rules (OFFLINE_FIRST §13) | B | Phase L |

## 10. Operational workflows

### 10.1 Online Kitchen order (pickup, pay at pickup)
```mermaid
sequenceDiagram
  actor C as Customer
  participant K as kitchen. storefront
  participant DB as Order core
  participant KDS as Kitchen KDS / admin.
  C->>K: browse, configure, add to cart
  K->>DB: api.quote_cart (on every cart view)
  C->>K: checkout (pickup ASAP, contact) → Place Order
  K->>DB: api.place_order(channel=online, idempotency_key, expected_total)
  DB-->>K: order 1042 (MK-261219-1042), group 1042-K pending, payment pay_at_pickup pending
  K-->>C: confirmation + email with tracking link
  DB-->>KDS: signal → snapshot refetch → new ticket (ONLINE)
  KDS->>DB: accept → start → ready
  DB-->>C: "ready for pickup" email (after 60 s); tracking shows Ready
  KDS->>DB: staff record payment (cash/card at counter) → complete
```

### 10.2 POS mixed order
1. The cashier selects All divisions, then adds Jollof Rice (Kitchen, $12.50) and two Bottled Water (Store, $1.00 each). Adding water from the Kitchen tile instead would create a separate Kitchen line at $1.50.
2. Checkout: walk-in with the name "Ama". The Kitchen group is pickup ASAP and the Store group is handed over at the counter. Payment: pay at counter (P1).
3. On submit, the order core creates order `1042` (`MK-261219-1042`) with:
   - group `1042-K`: pending, then accepted (auto-accept setting);
   - group `1042-S`: **completed** (counter handover).

   Payment status is `unpaid`.
4. The cashier records cash collected, and payment status becomes `paid`. With printing enabled, the counter printer prints the receipt.
5. The Kitchen KDS shows only `1042-K` (badge POS, "Also in this order: Store (2 items)"). The POS order detail shows the whole transaction with each group's live status.

### 10.3 Kitchen manager adds a product
The manager opens Catalogue → Products → New product and fills in:
- name, description, kind;
- variants (Regular / Large);
- Kitchen price per variant;
- category, tax category (prepared food), modifiers, image;
- prep minutes, station and ticket name;
- status Draft.

The manager saves, then clicks Publish (status active). The item appears on `kitchen.` and on the POS immediately, via tag revalidation.

### 10.4 Kitchen orders from several sources at once
1. 12:01: online order `1043` (pickup ASAP) is placed. Its group is released at once and appears on the KDS with the ONLINE badge.
2. 12:02: phone order `1044` is taken on the POS for pickup at 13:00. It is held (`scheduled`, release at 12:35) and shows only in "Upcoming".
3. 12:03: POS walk-in `1045` arrives with POS badge. The cook accepts `1043` and `1045` from the pass screen; the dashboard order list updates in under 2 s.
4. 12:35: `1044` is released automatically, and the chime plays.
5. A second screen bumps `1043` a moment after the first. It gets "Already updated" and refreshes. There is never a duplicate ticket.

### 10.5 Printing (after ADR-029 approval)
1. Group `1045-K` is accepted, and the transaction creates a kitchen-ticket job for the Kitchen printer.
2. The bridge is woken by a signal, claims the job, reports "printing", prints, and reports "printed". The KDS ticket shows the printed icon.
3. If the printer is out of paper, the job retries with backoff and banners appear. After 2 failures it moves to the fallback printer, if one is configured.
4. If the bridge crashes mid-print, the job becomes "unknown" and staff choose Reprint or Mark printed.

### 10.6 Internet outage (ADR-039)
1. The location loses internet. The POS keeps its cart but cannot submit, and KDS screens show "No connection" with actions disabled.
2. Staff switch to the paper fallback (pads, standalone card terminal).
3. When the connection returns, screens resynchronise automatically and paper orders are entered in the POS ("Entered after outage"). Print jobs that expired during the outage are reviewed on the print queue.

## 11. Future Store requirements (designed for, not built)

| ID | Requirement |
|---|---|
| FR-ST-01 | Store storefront at `store.`, sharing the customer account and session with the Kitchen (ADR-040). The Kitchen's customer design system and frame (ADR-084). **Built (M5.2):** home, categories, search, product links, packs, low stock. **Redesigned (ADR-101):** the landing frame, a page per category, product and search, sort and filters kept in the address (category, price, brand, on offer, in stock), brands, category photos and up to 8 extra photos per product. **Brands (ADR-150, 2026-12-27):** a list in Admin with logos, a page for each brand and one for all of them. Left: a category tree. |
| FR-ST-02 | Variant-rich products (sizes, packs) with SKU and barcode; weighed goods priced per unit of measure |
| FR-ST-03 | Stock-tracked offerings; out-of-stock blocks sale; low-stock alerts |
| FR-ST-04 | Store checkout through the same order core (pickup first; delivery later) |
| FR-ST-05 | Store back office (`admin.makolamarketplace.com/store`) mirroring the Kitchen modules, scoped to the Store, plus inventory (receipts, counts, adjustments, transfers (ADR-119)) and suppliers; a Store pick screen using the KDS |
| FR-ST-06 | Store staff and manager roles scoped to the Store |
| FR-ST-07 | Barcode scanning in the POS for Store items. Built (ADR-096) |

## 12. Future POS requirements (Phase 6)

- **Payments:** cash and card-present payments, split tender.
- **Cash management:** cash drawer and register sessions (open float, pay-ins and pay-outs, close with counted cash, variance); X/Z reports.
- **Corrections:** refunds and voids with supervisor approval.
- **Receipts:** email receipts. Printed receipts arrive earlier with the bridge.
- **Workflow:** held orders; PIN unlock and cashier switching.
- **Evaluate:** offline queueing (ADR-039, M6.7).
- **Other:** customer-facing display; POS delivery orders.

## 13. Non-functional requirements (summary; full list in PROJECT_MASTER §7)

| Area | Requirement |
|---|---|
| Responsiveness | Mobile-first customer UI; tablet-first POS and KDS |
| Performance | p75 LCP < 2.5 s on 4G for menu pages; order placement p95 < 800 ms server time; KDS change visible on other screens < 2 s typical |
| Accessibility | WCAG 2.2 AA |
| Availability | 99.9% target (bound by platform SLAs) |
| Reliability | Zero duplicate automatic prints in the soak test (gate G-9) |
| Recoverability | RPO ≤ 24 h before launch, with PITR evaluated at launch |
