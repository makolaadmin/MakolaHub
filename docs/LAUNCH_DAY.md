# Launch day: Kitchen and Store together (M3.9)

> The owner decided on 2026-12-22 that both open together (ADR-083). The lines marked **Store** depend on milestones M5.2 to M5.7, which are not built yet: check their wording against the finished screens before printing.

Print this page. Tick each box. Do not go to the next block until every box above it is ticked. Details: [LAUNCH_READINESS.md](LAUNCH_READINESS.md).

## Day before

- [ ] Every gate in LAUNCH_READINESS §1 is green, except the two real orders below.
- [ ] Production menu complete: dishes, sizes, options, prices, photos, categories.
- [ ] **Store:** grocery catalogue complete: fixed packs with prices, photos, categories and stock counts (Products → Import takes a spreadsheet, with an optional Brand column), category photos and extra product photos where they help; loose weighed items are not sold online.
- [ ] Admin → Administration → Settings → Sales tax (signed in as the admin): prepared food shows 8.25%, Confirmed. **Store:** every grocery rate shows Confirmed too, including any category added for soft drinks and candy.
- [ ] Admin → Administration → Settings: the phone and address are correct, and the customer sites show them. Admin → Location → Opening hours: the week and special days are correct for each division.
- [ ] Admin → Location → Ordering: prep estimate, last-order cutoff, cancel window, guest checkout, auto-accept, Card payment **off** (unless Stripe is live).
- [ ] Every staff member has signed in once and changed their password. Every manager and admin has an authenticator app. There are two admin accounts, so one can reset the other's two-step sign-in after a lost phone.
- [ ] **Store:** opening hours, ordering settings and staff accounts are set for the Store as well.
- [ ] Kitchen settings: missed-order alert on, sent to the manager on shift.
- [ ] Uptime monitor shows all five hosts green; alerts go to your phone.
- [ ] At the counter: KDS screens, the Store display and till charged, on Wi-Fi, set never to sleep; standalone card terminal charged; numbered paper pads; LAUNCH_READINESS §6 printed.

## Go live (morning, before opening)

- [ ] Vercel → Production → set `MAKOLA_LIVE_APPS=landing,kitchen,store,admin,pos` → redeploy.
- [ ] Open `/api/health` on the main site, `kitchen.`, `store.`, `admin.`, `pos.`: each says `"status":"ok"` and `"jobs":"ok"`.
- [ ] Run `MAKOLA_E2E_ROOT=makolamarketplace.com MAKOLA_E2E_SCHEME=https pnpm test:deployed`: all pass.
- [ ] Sign up as a test customer on `kitchen.`; the confirmation email arrives; `store.` shows you signed in; `admin.` and `pos.` still ask for a staff sign-in.
- [ ] Pair each Kitchen display: Admin → **Devices** → **Add device** → **Kitchen display** → enter the code at `admin.makolamarketplace.com/kds`.
- [ ] **Store:** pair the Store display the same way; it shows no Kitchen items.
- [ ] Pair each till: Admin → **Devices** → **Add device** → **POS till**, choose whether it opens on Order or Checkout → enter the code at `pos.makolamarketplace.com/pair`. Turn on **Registered tills only** (Administration → Settings).
- [ ] Customer's screen: Administration → Settings → **Zelle code** → upload the shop's code, then scan it with a phone and check the name. On each till open **Customer screen** and move it to the monitor facing the customer (ADMIN_QUICKSTART §5).

## Prove it works (acceptance)

- [ ] **Online:** place a real pickup order on `kitchen.`. It appears on the KDS within seconds → Accept → Ready (the "ready" email arrives) → take payment → hand over → Completed.
- [ ] **Till:** a cashier rings up a real order. It appears on the KDS → Ready → Completed. Payment shows in Admin → Orders. Then, in **Checkout**, scan two groceries with the real scanner, pay in cash, and check the change.
- [ ] **Store, mixed order:** order one dish and one grocery item together. One order number, one payment; the dish appears only on the KDS and the grocery item only on the Store display. Mark the grocery part ready first: the customer is **not** told "ready" yet. Mark the dish ready: one "ready" email arrives. Hand over.
- [ ] **Store, one part refunded:** cancel the grocery part of a second mixed order; the dish carries on and only the grocery amount comes off or is refunded.
- [ ] Every order shows the right total and tax in Admin → Orders. **M3.9 is done.**

## Open

- [ ] Admin → Ordering shows **Taking online orders** for the Kitchen and the Store; the checkout shows pickup times.
- [ ] Announce: website, social media, the sign at the counter.

## During the first service

- [ ] One manager watches Admin → Orders; KDS sound on.
- [ ] Rush or a problem in the kitchen: **Pause online orders** (Admin → Ordering). The till keeps selling.
- [ ] Internet down at the location: switch to paper (LAUNCH_READINESS §6).
- [ ] Site broken for everyone: pause online orders, then Vercel → last good deployment → **Promote to production**. Call the engineer.

## Close

- [ ] Every order is Completed or Cancelled; the till's **Unpaid** list is empty.
- [ ] Cash and card totals match the till's payments.
- [ ] Write in the launch log: orders taken, problems seen, what to change tomorrow.
