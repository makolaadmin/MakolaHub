# Makola: decisions for the owner

These items came out of the 2026-12-26 audit ([`MAKOLA_FULL_PROJECT_AUDIT.md`](MAKOLA_FULL_PROJECT_AUDIT.md)). Each one is a business rule rather than a bug: the code does what a written rule says, or no written rule covers the case. **The owner decided all ten on 2026-12-26** (the last column of the table, and a note under each heading). Nothing was built before that. Four choices needed work: D-5 (C), D-6, D-8 and D-9 (I-2). **All four were built on 2026-12-26** (migration 0160, ADR-145; [`MAKOLA_FIX_LOG.md`](MAKOLA_FIX_LOG.md) §8).

Every item gives:
- what happens today;
- the rule it follows;
- what that leads to;
- the options;
- a recommendation;
- what it means for the books.

Fixes already made are in [`MAKOLA_FIX_LOG.md`](MAKOLA_FIX_LOG.md).

| # | Decision | Audit | Urgency | Owner's choice (2026-12-26) |
|---|---|---|---|---|
| D-1 | Voiding a till sale after the goods were handed over | MAK-008 | Before the till is used with unpaid handovers | A: keep as it is |
| D-2 | Uncollected Store goods and stock | MAK-012 | Before Store pickup volume grows | A: keep as it is |
| D-3 | Shelf counts during trading hours | MAK-013 | Before staff count stock while orders are open | A: keep, as a procedure |
| D-4 | Kept charges in sales, tax and payment reports | MAK-020 | Before the first sales-tax filing; ask your accountant | C: keep as it is |
| D-5 | Shop server: who receives staff sign-in data | MAK-001 follow-up | Before any shop server is installed | A + C: built (0160) |
| D-6 | Giving back a refused refund while a chargeback is open | MAK-006 follow-up | Before online card payment is switched on | B: built (0160) |
| D-7 | Purchasing: one person can order, receive and pay | MAK-070 | Before purchasing is used by more than the owner | A: keep for now |
| D-8 | How far ahead customers may order, and stock held by unpaid orders | MAK-009 follow-up, MAK-010 | Before the online Store opens to the public | A (3 days): built (0160) |
| D-9 | Re-confirming three accepted risks | MAK-032 (R-129), MAK-072 (I-2), MAK-051 (R-65) | Before launch | R-129 keep, I-2 search only (built, 0160), R-65 keep |
| D-10 | What still says "Soon" on launch day | MAK-076 | Before launch | A: keep the labels |

---

## D-1. Voiding a till sale after the goods were handed over (MAK-008)

> **Decided by the owner, 2026-12-26:** **A. Keep it as it is.** Supervisors may void handed-over unpaid sales alone. Nothing to build.

**What happens today.**
- When one of the outlets in a till cart cannot take payment there, the till places the order unpaid with "handed over at the counter". The goods leave, the part is marked completed, and the order appears on the Unpaid list.
- A supervisor (`pos.order.void_unpaid`) can then void that order alone, with a free-text reason.
- The debt leaves the Unpaid list and the takings. Stock does not come back, because the goods are gone. Only the audit log records it.
- The Store's "payment before handover" setting applies to pickup only, not to counter handover.

**The rule today.**
- FR-P-21: supervisors may void unpaid till orders, with a reason. It does not say whether that includes goods already handed over.
- Q-22: the payment check at handover is for pickup only.
- ADR-052: stock is not returned when the food was made.

**What that leads to.** One person can hand goods over and then erase what is owed. Cash-ups never show it.

**Options.**
- **A. Keep it as it is.** Supervisors may void handed-over unpaid sales alone.
- **B. No void after handover.** A void applies only to a sale that has not happened. A handed-over unpaid order stays on the Unpaid list until it is paid or written off.
- **C. Write-offs with a second person.** As B, plus a separate *Write off* action: a manager approves it (the existing manager-approval flow), it gets its own status ("written off"), and it is listed in Finance with the amount and reason.

**Recommendation: C.** B alone leaves no way to close a genuine bad debt. C closes it with a second person and a visible figure.

**Accounting.** Under A the loss appears nowhere. Under C a written-off amount is visible as a loss (shrinkage or bad debt), separate from sales and from voids.

**If you choose B or C:** `api.pos_void_unpaid` would refuse an order with a completed part (pgTAP test). For C, a new write-off function with approval and an ADR.

---

## D-2. Uncollected Store goods and stock (MAK-012)

> **Decided by the owner, 2026-12-26:** **A. Keep it.** Uncollected Store goods stay out of stock until a shelf count corrects them. Nothing to build.

**What happens today.** When a pickup is not collected by its deadline, its parts are cancelled as "Not collected" and the charge is kept (ADR-090, ADR-103). No stock comes back, for the Kitchen or for the Store. Counter refunds never offer "return to stock".

**The rule today.** ADR-052: "stock is not returned, because the food was made". It was written for the Kitchen before the Store existed.

**What that leads to.** Packaged Store goods go back on the shelf, but the system still counts them as sold. Online, they can show as low or sold out, and every count shows an unexplained gain.

**Options.**
- **A. Keep it.** Correct stock with a count.
- **B. Store goods come back.** Tracked Store items in an uncollected part are returned to stock automatically. Kitchen food is not.
- **C. Staff choose.** Uncollected Store parts list their items with "Put back on the shelf" for the person who reshelves them.
- **D. B or C, plus "return to stock" on counter refunds** for goods brought back.

**Recommendation: B, plus D later.** Packaged goods are almost always reshelved, and an automatic return keeps online stock right without a step someone can forget.

**Accounting.** The kept charge is unchanged: the customer is still charged under ADR-090. Only stock quantities change. Stock value goes up by the items' cost, and a later count no longer shows the gain.

---

## D-3. Shelf counts during trading hours (MAK-013)

> **Decided by the owner, 2026-12-26:** **A. Keep it.** Count only when no orders are open; this is a staff procedure, not enforced by the system. Nothing to build; add it to the staff instructions.

**What happens today.**
- Stock comes off the system when an order is placed. Store goods stay on the shelf until they are packed.
- A count sets the system to the number counted.
- Example: 10 on the shelf and 3 in open orders, so the system says 7. A count of 10 sets it to 10. After packing, the shelf holds 7 and the system says 10.

**The rule today.** The stock ADR: "the number on the shelf; the difference becomes one count movement".

**What that leads to.** Every count taken while orders are open overstates stock, which leads to overselling online.

**Options.**
- **A. Keep it.** Count only when no orders are open, written as a procedure.
- **B. Count what the shelf should hold.** The count screen shows "3 in open orders". The system compares the count with what is on hand plus open orders not yet handed over, and posts only that difference.
- **C. Block counting** of an item while it has open orders.

**Recommendation: B.** It matches what staff physically see and keeps the ADR's rule (the number on the shelf), applied correctly.

**Accounting.** Only stock quantities change. Fewer false gains and losses show in counts.

---

## D-4. Kept charges in sales, tax and payment reports (MAK-020)

> **Decided by the owner, 2026-12-26:** **C. Keep it as it is**, and reconcile by hand. Nothing to build.

**What happens today.**
- A part cancelled as "Not collected" keeps its charge, because the food was made (ADR-090, ADR-103).
- Reports count only completed parts as sales (ADR-078). That money, its sales tax and its payment line therefore appear only under Cancellations.
- Finance → Transactions does count the payment, so Reports and Finance do not agree.
- Local example: a $1.62 kept Kitchen part and a $43.37 Store part were paid together, $44.99 in cash. The report's payment lines show $43.37.

**The rules today.** ADR-078 (sales are completed parts) and ADR-090/ADR-103 (a charge is kept). Each works as written; together they leave money in no sales or tax figure.

**What that leads to.**
- Cash-ups and payment-method totals do not match the drawer or the card provider.
- Sales tax collected on kept charges is not in the sales-tax figure.

**Options.**
- **A. Count kept charges as sales** on the day they are kept (net, tax, payment).
- **B. A separate "Kept charges" line** in Reports and on the Dashboard, with its own tax and payments, included in the money totals.
- **C. Keep it as it is**, and reconcile by hand.

**Recommendation: B, confirmed with your accountant (Q-04).** It keeps "sales" meaning handed-over goods, while every dollar and its tax appears in the totals.

**Accounting.** Under C, sales tax collected on kept charges may be under-reported on the return. A and B fix that. The difference between them is how the figure is labelled in the books.

---

## D-5. Shop server: who receives staff sign-in data (MAK-001 follow-up)

> **Decided by the owner, 2026-12-26:** **A and C.** Keep what a shop server receives as built, and **only a platform admin may register a shop server**. Built 2026-12-26 (0160, ADR-145).

**What was fixed (ADR-137).** A shop server now receives only the sign-in data of **active staff whose roles reach its location**:
- password hashes;
- **verified** authenticators (needed for two-step sign-in during an outage, as you decided in Q-29);
- no recovery or change tokens.

**Platform admins (anyone with `staff.manage`) are not sent.** They sign in through the cloud.

**What stays as documented.** A manager with `devices.manage` and two-step sign-in registers the shop server (OFFLINE_FIRST §13). The location manager role has that permission.

**What it means.**
1. **Platform admins** cannot sign in at the shop server during an internet outage. Managers and staff of the location can.
2. **Whoever registers a site** receives, through its server, the password hashes and authenticator secrets of their location's staff. That is inherent in signing in offline (Q-29), but it means a location manager effectively holds those secrets.

**Options.**
- **A. Keep both as built.** This is the recommendation.
- **B. Send platform admins too**, so the owner can sign in at the shop during an outage. This puts the business's highest-privilege secrets on every shop server.
- **C. Only a platform admin may register a shop server** (the audit's first suggestion). This is stricter than the documented rule; location managers would ask you to register it.
- **D. Do not send authenticators.** Privileged actions are impossible during an outage (the alternative listed under Q-29).

**Recommendation: A, and consider C.** Shop servers are rare and registered once, so C costs little and keeps the staff secrets under your control.

**Accounting.** None.

---

## D-6. Giving back a refused refund while a chargeback is open (MAK-006 follow-up)

> **Decided by the owner, 2026-12-26:** **B. Refuse** a counter settlement while the payment has an open dispute ("This payment has an open chargeback; wait for it to close."). Built 2026-12-26 (0160, ADR-145).

**What happens today.**
- When Stripe refuses a refund for good, Finance can give it back another way: cash, direct pay or check (ADR-114 point 4).
- Since ADR-138, this can no longer exceed the payment.
- Nothing stops it while the customer **also** has an open chargeback on that payment. The customer could then be paid back twice: once at the counter and once by their bank.

**The rule today.** None. ADR-114 does not mention chargebacks. Stripe itself refuses card refunds on a disputed charge, but a counter payment is not a Stripe refund.

**Options.**
- **A. Keep it.** Staff check the order's "Chargeback" banner before paying out.
- **B. Refuse** a counter settlement while the payment has an open dispute, with a message: "This payment has an open chargeback; wait for it to close."
- **C. Warn but allow.** The settle panel shows the dispute and asks for a second confirmation.

**Recommendation: B.** A chargeback already returns the money through the bank. Paying out at the counter at the same time is almost never right, and it is easy to undo once the dispute closes.

**Accounting.** Under A, a double payout is a direct loss that is only found when the dispute closes.

---

## D-7. Purchasing: one person can order, receive and pay (MAK-070)

> **Decided by the owner, 2026-12-26:** **A. Keep it for now.** Review the Finance payments list each week; revisit (B) once anyone other than the owner pays suppliers. Nothing to build.

**What happens today.**
- A division manager can do three things alone, with two-step sign-in but never a second person:
  - raise a purchase order;
  - mark it received in Check delivery;
  - pay the supplier, singly or in a pay run.
- Every step is in the audit log, and the pay run fills in only a missing invoice total (ADR-140).

**The rule today.** The purchasing ADRs give each step a permission. None of them asks that the steps be done by different people.

**What that leads to.** One person could order goods that never arrive, mark them received, and pay a supplier of their choice. It would be visible only to someone who reads the audit log or checks deliveries against the shelf.

**Options.**
- **A. Keep it.** It suits a small team where the owner does all three. Review the Finance payments list each week.
- **B. A second person for payment.** Paying a delivery that the same person received needs a manager's approval, through the existing manager-approval flow.
- **C. Full separation.** The person who raised an order can neither receive it nor pay for it.

**Recommendation: A for now, B once anyone other than the owner pays suppliers.** C is heavy for a small team and would block work on days when one manager is in.

**Accounting.** Under A, a false delivery is found only at stock count or reconciliation. Under B, every supplier payment has two names on it.

---

## D-8. How far ahead customers may order, and stock held by unpaid orders (MAK-009 follow-up, MAK-010)

> **Decided by the owner, 2026-12-26:** **A only: one horizon of 3 days.** The database accepts online orders only as far ahead as the page offers. No cap per item (B), no pay-now (C), no review list (D). Built 2026-12-26 (0160, ADR-145).

**What happens today.**
- **Online scheduled times (since ADR-142):** an online pickup must be on the 15-minute grid and no sooner than the prep time allows.
- **How far ahead:** three limits disagree:
  - the checkout page offers **3 days** ahead;
  - `api.pickup_times` offers **at most 7**;
  - the database accepts up to **14**.
  - With a changed form field, a customer can still order up to 14 days ahead.
- **Stock:** a pay-at-pickup order takes tracked stock when it is placed (ADR-052, §7.4). A scheduled order is held, off the kitchen screen, until shortly before pickup.
- **Quantity:** one order may carry 40 lines of up to 99 each. The limits per contact, network address and location (ADR-130) cap how many orders, not how much is in one.
- **Together:** one unpaid guest order 13 days ahead could take all of a Store item and show it as sold out online for up to two weeks. In the audit's test, 48 bottles of water went to 0.

**The rule today.**
- Taking stock at order time is deliberate: it means the item is there at pickup.
- Nothing written sets the horizon, or caps the quantity of one item per online order.

**What that leads to.** A competitor or a bot could empty the online Store without paying. Staff would notice only by looking at held orders.

**Options.** These can be combined.
- **A. One horizon.** The database accepts online orders only as far ahead as the page offers: 3 days, or a number you set.
- **B. A cap per item.** Online, at most N of one tracked item per order, for example 12, set per outlet. Larger orders go through the counter or the phone.
- **C. Pay now for large or far-ahead Store orders.** Needs online card payment switched on.
- **D. A review list.** Admin lists held orders that hold stock, and flags large guest orders.

**Recommendation: A (3 days, as the page shows) together with B.** Both are small database changes with no effect on normal customers. C waits for card payment. D is useful later.

**Accounting.** No direct effect. Stock held by an order that is never collected comes back only as D-2 decides.

**If you choose A or B:** `private.resolve_cart` would refuse later times and larger quantities online (pgTAP), and the cart would say why.

---

## D-9. Re-confirming three accepted risks (MAK-032, MAK-072, MAK-051)

> **Decided by the owner, 2026-12-26:** **R-129: A, keep** (app-only Finance and Reports window). **I-2: B, search only:** below manager, a customer result needs at least 3 typed characters and there is no paging; the full list stays with managers. Built 2026-12-26 (0160, ADR-145). **R-65: A, keep:** pair every device before the launch is announced; revisit before a second location opens.

Each of these was accepted in an earlier decision. The audit found nothing that makes them worse, except MAK-047, which is now fixed. They are listed so that the acceptance is yours, made with the launch in view.

**R-129 (MAK-032): the Finance code window is checked by the app only.**
- **Today:** the database requires `finance.manage` with two-step sign-in for every Finance row. The "enter your code shortly before" window (ADR-121) is checked by the web app.
- **Risk:** someone holding a signed-in staff session could read Finance without the recent code. Session cookies are HttpOnly, so a page script cannot take them.
- **Options:** **A.** Keep it. **B.** Record the code time on the staff session and check it in the database as well (one migration and pgTAP).
- **Recommendation:** A at launch. B if more than two people hold `finance.manage`.

**I-2 (MAK-072): cashiers and Kitchen staff can look up every customer's email and phone.**
- **Today:** `customers.view` (ADR-072) lets till and Kitchen staff find a customer by name, email or phone, and page through the list.
- **Risk:** one staff account can copy the whole customer list.
- **Options:** **A.** Keep it. **B.** Search only: a result needs at least 3 typed characters and no paging, and the full list stays with managers. **C.** Mask email and phone for roles below manager.
- **Recommendation:** B. Counter lookup still works, and copying the list becomes slow and visible in the audit log.

**R-65 (MAK-051): one shared limit on wrong pairing codes.**
- **Today:** 30 wrong codes in 10 minutes blocks pairing for every location.
- **Risk:** anyone can keep pairing blocked, for example on launch day while tills and screens are being set up.
- **Options:** **A.** Keep it, and pair devices before the launch is announced. **B.** Pair through the app server with a limit per client, and keep a higher shared ceiling.
- **Recommendation:** A for launch day, because every device can be paired beforehand. B before a second location opens.

**Accounting.** None.

---

## D-10. What still says "Soon" on launch day (MAK-076)

> **Decided by the owner, 2026-12-26:** **A. Keep the labels.** Nothing to build.

**What happens today.** These places show a greyed "Soon" label:
- **Checkout:** *Delivery* (waits on FR-C-15 and Q-03), and *Pay online* when card payment is switched off for an outlet.
- **Admin:** modules not built yet, listed greyed with "Soon". Only staff who see settings are shown them.
- **Devices:** printers (M3b, waiting on ADR-029 and the hardware spike).

**The rule today.** The roadmap shows each of these as planned, not built. CLAUDE.md forbids marking an incomplete feature as done, so the label is accurate.

**What that leads to.** Customers see two options they cannot choose. This is honest, but some read it as unfinished.

**Options.**
- **A. Keep the labels.**
- **B. Hide Delivery and Pay online for customers until they work.** Keep "Soon" in Admin, where it helps staff plan.
- **C. Hide every "Soon".**

**Recommendation: B.** Customers see only what they can use, and staff still see what is coming. This is a small display change, made only if you choose it.

**Accounting.** None.
