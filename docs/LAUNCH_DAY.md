# Kitchen launch day (M3.9)

Print this page. Tick each box. Do not go to the next block until every box above it is ticked. Details: [LAUNCH_READINESS.md](LAUNCH_READINESS.md).

## Day before

- [ ] Every gate in LAUNCH_READINESS §1 is green, except the two real orders below.
- [ ] Production menu complete: dishes, sizes, options, prices, photos, categories. The confirmed tax rate is in.
- [ ] Admin → Location: business details, opening hours, special days, contact and address are correct.
- [ ] Admin → Ordering: prep estimate, last-order cutoff, cancel window, guest checkout, auto-accept, Card payment **off** (unless Stripe is live).
- [ ] Every staff member has signed in once and changed their password. Every manager and admin has an authenticator app.
- [ ] Kitchen settings: missed-order alert on, sent to the manager on shift.
- [ ] Uptime monitor shows all four hosts green; alerts go to your phone.
- [ ] At the counter: KDS screens and till charged, on Wi-Fi, set never to sleep; standalone card terminal charged; numbered paper pads; LAUNCH_READINESS §6 printed.

## Go live (morning, before opening)

- [ ] Vercel → Production → set `MAKOLA_LIVE_APPS=landing,kitchen,admin,pos` → redeploy.
- [ ] Open `/api/health` on the main site, `kitchen.`, `admin.`, `pos.`: each says `"status":"ok"` and `"jobs":"ok"`.
- [ ] Run `MAKOLA_E2E_ROOT=makolamarketplace.com MAKOLA_E2E_SCHEME=https pnpm test:deployed`: all pass.
- [ ] Sign up as a test customer on `kitchen.`; the confirmation email arrives; `store.` shows you signed in; `admin.` and `pos.` still ask for a staff sign-in.
- [ ] Pair each Kitchen display: Admin → Kitchen displays → **Add display** → enter the code at `admin.makolamarketplace.com/kds`.
- [ ] Pair each till: Admin → Location → **Add POS till** → enter the code at `pos.makolamarketplace.com/pair`. Turn on **Registered tills only**.

## Prove it works (acceptance)

- [ ] **Online:** place a real pickup order on `kitchen.`. It appears on the KDS within seconds → Accept → Ready (the "ready" email arrives) → take payment → hand over → Completed.
- [ ] **Till:** a cashier rings up a real order. It appears on the KDS → Ready → Completed. Payment shows in Admin → Orders.
- [ ] Both orders show the right total and tax in Admin → Orders. **M3.9 is done.**

## Open

- [ ] Admin → Ordering shows **Taking online orders**; the checkout shows pickup times.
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
