# Admin quick start

Set up the back office on this computer and add your first product.

## 1. Start

Needs Docker Desktop (running), Node 24 and pnpm 11.

```sh
pnpm install
cp .env.example .env.local     # first time only
pnpm db:start                  # local database with demo menu and staff
pnpm dev
```

## 2. Sign in

Open **http://admin.localtest.me:3000**.

| Username | Password | Can |
|---|---|---|
| `kmanager` | `makola-dev-password` | Everything in Kitchen, including prices |
| `smanager` | `makola-dev-password` | Everything in the Store, including prices; nothing in the Kitchen |
| `kstaff` | `makola-dev-password` | View products, mark sold out (the Products page shows "View only" instead of **New product**) |

First sign-in as `kmanager`: **Set up authenticator app**, scan the QR code with any authenticator app (Google Authenticator, Microsoft Authenticator, 1Password), enter the 6-digit code. Prices need this step.

You land on **Products**. The menu on the left lists every Admin area; the ones marked **Soon** are coming. **Dashboard**, at the top of the menu (or the Makola mark), shows the day at a glance: whether the shops are open, sales today, this week and this month, today's orders, what needs attention and the orders next due. Each figure opens the page it comes from, and each person sees only what they may.

## 3. Add a product

1. **New product**. If you run both the Kitchen and the Store, choose **Kitchen dish** or **Store product**.
2. Name, price, photo (JPG, PNG or WebP, any size). A **Barcode** and a **Product code (PLU)** are optional. For more than one size, use **Add size**.
3. Pick a **Category**.
4. **Create product**. You return to the Products table, which confirms the product by name.

**In the Store** (signed in as `smanager`) the form asks for a price, with an optional barcode and product code (PLU). Only when a product comes in packs, press **Add pack** to name the first ("5 lb bag"), and again for each other one. With a scanner, just scan: the code goes to **Barcode**, wherever the cursor is. New Store products track stock, so receive some with **Inventory → Stock → Receive items** before they can be sold. Only fixed packs can be added; loose weighed items stay in the shop. The Products search also finds a scanned barcode.

**Many Store products at once** (ADR-098): **Products → Import**. Download the template and fill it in, one row per pack (rows with the same name are one product's packs), then save it as CSV. Choose **Drafts** or **On sale**, then the file: it is checked at once, and the list shows the rows to fix first, then the new products and those the Store already sells (left out). Nothing is imported while a row needs fixing. Then press **Import**. Tax is a tax category's name; empty means Grocery (exempt). A category the file names that the Store does not have is added. A pack without a Stock count has none on hand until you receive some. Format the Barcode column as text in the spreadsheet, or long barcodes are spoiled. **Brand** is optional, one per product ("Mama Gold"); the Store's filters list it. Photos are added on each product's page.

**Store photos and brands** (ADR-101): type a Store product's **Brand** and choose it, or add a new one. **Catalogue → Brands** lists them all: open one to give it a **Logo** or change its name on all its products, and switch it off to take its page and filter away (its products stay for sale). A brand with no products can be deleted. Add all of a product's photos before you save: they go together. Under **Photos** there is room for up to 8 more photos besides the main one, shown on its page in the shop (add them, or press × on one to take it off, then save). Under **Categories**, open any category to give it a **Photo**. A Store category shows it on its tile in the shop (without one, its first product's photo); a Kitchen category shows it beside its name on the menu (without one, its icon).

To sell loose meat, fish or produce, set **Per** to **lb** beside its price: "8.99 per lb". It sells at the till only, where the cashier types the weight, and its stock is received and counted in lb. **Per** cannot change once saved; remove the row and add another.

It is on the Kitchen menu right away: **http://kitchen.localtest.me:3000**.

| To | Do |
|---|---|
| Keep it off the menu while you work | Status **Draft** |
| Hide it for now | Status **Hidden** |
| Stop online or POS sales only | Switch off **Online** or **POS** |
| Show it under Popular | Switch on **Featured** |
| Mark it sold out | **⋯** on its row › **Mark sold out** |
| Remove it | **⋯** › **Archive** (restore from the **Archived** tab) |

## 4. Pair a kitchen screen

1. Sign in as **gmanager** or **kmanager** (it asks for an authenticator code; the Kitchen manager manages the Kitchen's displays, ADR-064) and open **Devices** in the menu.
2. Choose **Add display** (as gmanager: **Add device** → **Kitchen display**): name it (for example "Pass"), choose Interactive or Display only, Board or List, the orientation, and whether it starts in full screen or kiosk mode.
3. On the screen, open http://admin.localtest.me:3000/kds/pair and type the 8-character code within 10 minutes.
4. Tap **Tap to start** to turn on the chime and keep the screen awake.

Admin never shows the board itself. Use **Manage** on a display to change its settings, get a new code or revoke it; the order's **⋯** menu on **Orders** to hide a ticket nobody marked served; **Kitchen settings** for when tickets turn amber and red, and the **missed-order alert** (an email to chosen staff when an order is not accepted after N minutes; locally it lands in Mailpit). A Kitchen manager (kmanager) sees the Kitchen's displays only; a location manager (gmanager) or an admin also sees the tills, with a filter by type (ADR-091).

**The Store's packing display (ADR-095).** Sign in as **smanager** (authenticator code), open **Devices** and choose **Add display**: it is a Store display. Pair it the same way. A Store screen shows only the Store's part of each order, in three columns, **New · Packing · Packed**: tap **Start packing**, tick each line as you pick it (ticks are saved), then **Packed**. A mixed order says how far the Kitchen part is. **Store display settings** has the chime, the timers and how long packed orders stay on screen. A missing item is taken out in **Orders**, not on the screen.

## 5. Set up a till and sell

1. Signed in as **gmanager**, open **Devices** and choose **Add device** → **POS till**. Name it (for example "Front till") and choose what it **Opens on**: Order (a menu to tap) or Checkout (scan and take payment). Cashiers can still switch; the next sign-in starts on your choice again. To change it later, open the till in the list.
2. On the computer or tablet that will be the till, open http://pos.localtest.me:3000/pair and type the code.
3. Sign in there as a cashier:

| Username | Password | Sells |
|---|---|---|
| `unified` | `makola-dev-password` | Kitchen and Store |
| `kcashier` | `makola-dev-password` | Kitchen only |
| `psuper` | `makola-dev-password` | Kitchen and Store, and can void unpaid orders |

Managers can sell too (`kmanager` the Kitchen, `smanager` the Store, `gmanager` both), with their authenticator code (ADR-087).

**The customer's screen (ADR-111):** plug a second monitor into the till and set the computer to extend its desktop. On the till, open the menu under your initials and choose **Customer screen** (allow pop-ups if the browser asks), move the new window to that monitor, press the button in its corner to fill it, then click once on the till: a scan goes to the window clicked last.

Choose **Walk-in** or **Call-in** above the menu; a call-in order needs the customer's name and phone number. Tap dishes to fill the cart, then **Submit**. A note goes beside the totals; promo codes and points are under **Extras**. Take payment on the next card, or later from **Orders → Unpaid**. To add to an order the kitchen has not finished, open it in **Orders** and choose **Add items**: the extra items go as their own ticket, "Add-on to 1042", paid on their own. After 10 idle minutes the register locks; the cashier's password opens it again. To disconnect a till, use **Revoke** on its row in Devices.

**To check a customer out**, choose **Checkout** beside Order. Scan each item, wherever the cursor is, or type its name. Two low notes mean the scan added nothing, and the till says why. **"No item has the barcode …"** means the scanner works but the product has no barcode yet: open the product in Admin → Products and scan it there. For something without a barcode, type its product code (PLU) and press Enter. Tap a quantity or a weight to type it on the keypad. For cash, type what the customer gave you and tap **Cash**; the change shows at once (**Cash** alone means the exact amount). For a card, charge the card machine first, then tap **Card**. **+** keeps a sale waiting while you serve someone else. **Customer** finds a saved customer by name, last four digits or email; tap them, or **Add** a new one. An order made earlier is paid from **Orders**. The items at the bottom are those without a barcode; turn on **Featured** for a product in Admin → Products to put it first.

For something sold by weight (Goat Meat in the demo), weigh it on your scale, tap the item, type the weight and press **Add to Order**. Tap the weight in the cart to correct it.

## 6. Opening hours and ordering

Signed in as **kmanager** (with the authenticator code), open **Location → Opening hours** to set the week under **Weekly hours** or add a holiday under **Special days**, and **Location → Ordering** to pause online orders in a rush (the till keeps selling), turn guest checkout off, change the prep estimate, or choose under **Accept automatically** whether online and till orders skip Pending. For the Kitchen, **Automatic status** moves orders along by themselves (ADR-103): accepted at once, Preparing 5 minutes later, Ready 30 minutes before pickup. Paying at the till marks an order collected; an order nobody marks collected an hour after pickup shows on **Orders** under **Not marked collected**, where a manager presses **Collected** or **Did not come**. Turn it on when few orders are open: it moves every open order at once. Checkout follows at once. `kstaff` sees both pages read-only, but can pause and reopen online orders.

**Administration → Settings** holds what the Kitchen and the Store share, for the **admin** only (with the authenticator code): the phone, email and address, sales tax, the time zone, the **Zelle code** customers scan at the till (a picture of the square code alone), and **Registered tills only**. A new phone number, address or opening hour shows on the customer sites at once (ADR-107).

**Sales tax** is a card on that page. It lists each tax category with how many products use it, the rate charged now and whether it is **Confirmed**, **Not confirmed** or **Not set** (orders for items in a category with no rate are refused). **Edit** a category to enter the rate as a percent (8.25), tick **Confirmed by accountant** and add a note. A new rate applies to orders placed from then on; past orders keep the rate they were charged, and the history is kept. Tax is never changed with SQL. **Add category** adds one with its rate (for example "Soft drinks and candy", 8.25%); **Edit** also renames one, and **Delete** removes one: if products use it, choose the category they move to. Orders already placed keep the tax they were charged. Then set each product's tax category on its page (or in the import file's Tax column).

**Card payment** (on the same page) turns on **Pay now** at checkout once Stripe test keys are in `.env.local` and `pnpm payments:dev` has run (restart `pnpm dev`, and keep `pnpm stripe:forward` running). Pay with the test card 4242 4242 4242 4242, any future date and any CVC; 4000 0000 0000 0002 is declined. The order reaches the kitchen screens once paid. On the order page, **Refund** (with a reason and the authenticator code) returns what remains. As **admin**, **Administration → Settings → Online payments** shows whether Stripe is connected and what is missing.

## 7. Customers

Signed in as **kmanager** (with the authenticator code), open **Marketing → Customers**, search by name, email or phone and open a customer: their Kitchen orders, a summary, and staff notes every division sees. **Edit contact** corrects a name, phone or (for a guest) email; an account's email is its sign-in address, which only the customer changes. **Block online orders** (with a reason) stops them ordering on the website, as an account or as a guest with the same email; the till still serves them. A guest who later signs up and confirms the email finds their guest orders in **My orders**. `kstaff` sees customers read-only.

## 8. Staff

Signed in as **admin** (with the authenticator code), open **Administration → Staff** and choose **Invite staff**: a first and last name, a username and a role (for example Cashier, Makola Kitchen); email and phone are optional. Copy the temporary password shown, which appears only once, and give it to them. At their first sign-in they choose their own password. On their page you add roles or extra permissions (an extra permission also gives the screen it needs, and the dialog says which), read **What they can do**, choose the app that opens after sign-in, **Reset password** (signs them out and gives a new temporary password), **Reset two-step sign-in** for someone who lost or replaced their phone (shown when they have an authenticator app: it signs them out everywhere, and they set the app up again at their next sign-in; the password stays the same, so after a stolen phone also use **Reset password**; you cannot reset your own, so ask another admin), **Suspend** or **Reactivate**, and **Deactivate** someone who has left. If you see both divisions' staff, **All**, **Kitchen** and **Store** beside the search narrow the list. Only the admin changes staff; `kmanager` sees the Kitchen's staff read-only.

**Edit details** on their page keeps their name, email, phone, job title, employment, start date and staff number, which their manager also sees, and their emergency contact, date of birth, home address and private notes, which only the admin sees.

**Your own roles.** Open **Administration → Roles and permissions**. The ready-made roles cannot be changed: open one and choose **Copy role**, or choose **New role**. Tick what the role may do (what a tick needs is ticked with it), name it and choose **Create role**; then give it to people on their Staff page. A later change counts at once for everyone who has the role. To delete a role, first remove it from those people.

## 9. Reports

Signed in as **kmanager** (with the authenticator code), open **Finance → Reports**. It shows Kitchen sales for the last 7 days, counted when an order is handed over. Someone with both divisions, such as the admin, sees them added together and can pick **All**, **Kitchen** or **Store**; an order with a part in each counts once under All. Choose another range (or **Custom** with two dates). Read the key figures, the daily chart (hover, or use the arrow keys) and the **Money** card. Then open a tab (By day, By item, Payments, Cashiers, Cancellations and more) and choose **Export CSV** for a spreadsheet. `kstaff` cannot open reports.

## 10. Promotions and rewards

Signed in as **kmanager** (with the authenticator code), open **Marketing → Promotions**.
The Kitchen's and the Store's promotions are one list. If you manage both, first choose **Kitchen** or **Store** in the panel when you create one; it cannot be changed afterwards.
- **New offer:** a name customers see (for example Lunch deal), % or $ off, and which dishes. The menu and the till show the new price at once.
- **Promo codes → New code:** a code such as WELCOME5, the saving, and optional limits. Customers type it at checkout; cashiers type it in the till's checkout. An order takes a code or points, not both, and a code is only used when it saves more than the offers.
- **Banners → New banner:** a headline, one line, a wide photo and an optional button to a dish or a category. Up to three are on at once in the Kitchen, and three in the Store. To change their order, use **Move up** and **Move down** in a banner's menu.

To start points, open **Marketing → Rewards**, turn **Rewards on** and choose the rates. Signed-in customers then earn points when their order is handed over. A reward can be used with offers but not with a promo code, and points lapse after 12 months without an order. A customer's points, and **Adjust points**, are on their page under **Customers**. `kstaff` sees promotions read-only.

## 11. Stock

Most dishes are made to order and need no stock. For a bottled drink, open the product under **Catalogue → Products** and set **Stock** to *Sold out at zero* (it disappears from the menu and the till when none are left) or *Keep selling at zero*.

Signed in as **kmanager** (with the authenticator code), open **Inventory → Stock**.

**When a delivery arrives**, press **Receive items**: choose the supplier, scan the invoice (hold it on something darker, or choose a photo or a PDF), list what arrived and **Submit**. Type a name or scan a barcode to add an item; something that is not in the stock list can be added by its name.

For one item, choose it in the list:
- **Waste** for what was broken or thrown away, always with a reason.
- **Count** with the number on the shelf: the difference is recorded for you. Use it to put a wrong number right too.
- **Show as low at:** the item shows as Low at or under this number.

**Save** keeps all of it and closes the panel.

**Inventory → Suppliers** lists everyone you buy from, for stock and for equipment. Choose one to see its deliveries, its items with the last cost and how to reach it. Switch off one you no longer use: it keeps its history.

**To pay a supplier**, choose **To pay** in the list, open the supplier and the delivery. **Invoice details** takes the number, the total and the costs, with the scan in view. **Record payment** writes down what you paid; it moves no money. A delivery recorded by mistake is taken back there too, and its stock comes off again.

**A tablet for employees.** Under **Devices → Add device → Stock tablet**, give it a name and open the address it shows on the tablet, then type the code. Employees tap their name. The first time, they choose a 4-digit PIN with their Makola password; after that the PIN is enough. They can **Receive items**, **Count stock** and do **Room checks**. **Lock** it when done; it locks itself after 5 minutes.

A finished count waits on **Stock → Counts**, where you see what differs and **Approve** or **Discard** it. To let counts change the stock at once, switch off **A manager approves each count** under **Administration → Settings**.

Sales take stock away by themselves. **History** on the Stock page lists every change.

## 12. Audit log

Signed in as **admin** (with the authenticator code), open **Administration → Audit log** to see who changed what: prices, stock, settings, staff, sign-ins and more. Filter by area, person and dates, and choose an entry to see what it was before and after. Managers cannot open it.

## 13. Start over

`pnpm db:reset` restores the demo menu and removes everything you added.

These accounts and passwords exist only on this computer. Real staff are invited by the admin (section 8).
