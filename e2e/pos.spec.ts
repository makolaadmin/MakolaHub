import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DEV_PASSWORD, openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { deviceCode, id, openRegister, returnStock, revokeDevices } from "./till-helpers";
import { cancelOpenOrders } from "./order-helpers";

/**
 * The POS register (M2.7; ADR-031, ADR-057; UI_UX §3). A till pairs with a
 * one-time code; cashiers sign in on it and sell what their own role allows.
 * One order can hold Kitchen and Store items; the Kitchen part reaches the KDS
 * at once. Codes are issued in SQL here: Admin → Devices is covered by kds.spec.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
let till: { context: BrowserContext; page: Page };
let kds: { context: BrowserContext; page: Page };
let restoreHours: () => Promise<void>;
let autoAcceptPos: boolean;

/** The account button's name says who is signed in and on which till. */
const account = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });

async function signOut(page: Page, name: string) {
  await account(page, name).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
}

/** From the cart to Checkout, paid in cash with the exact amount, and back; the order's number. */
async function payAtCheckout(page: Page): Promise<string> {
  await page.getByRole("button", { name: /^Checkout \$/ }).click();
  await page.getByRole("button", { name: /^Tender \$/ }).click();
  await page.getByRole("button", { name: "Exact", exact: true }).click();
  await page.getByRole("button", { name: /^Accept/ }).click();
  const paid = page.getByRole("region", { name: "Sale paid" });
  const number = (await paid.getByRole("heading").textContent())!.replace("Sale ", "").trim();
  await page.getByRole("button", { name: "Next customer" }).click();
  await page.getByRole("radiogroup", { name: "Till side" }).getByRole("radio", { name: "Order" }).click();
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
  return number;
}

/** Closes the Kitchen for the rest of today while `run` is going, as after its last-order time. */
async function afterLastOrders(run: () => Promise<void>) {
  const today = "(now() at time zone 'America/Chicago')::date";
  await sql(
    `insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
     values ($1, ${today}, true, $2)`,
    [id("a0c1"), `Till ${stamp}`],
  );
  try {
    await run();
  } finally {
    await sql("delete from public.division_location_special_hours where note = $1", [`Till ${stamp}`]);
  }
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  restoreHours = await openAllDay([id("a0c1"), id("a0c2")]);
  // The Kitchen accepts till orders by itself (the seed's setting, which Admin can change).
  autoAcceptPos = (await sql("select auto_accept_pos from public.division_locations where id = $1", [id("a0c1")]))
    .rows[0].auto_accept_pos;
  await sql("update public.division_locations set auto_accept_pos = true where id = $1", [id("a0c1")]);
  // A Kitchen display beside the till, for the order to land on.
  kds = { context: await browser.newContext(), page: undefined as unknown as Page };
  kds.page = await kds.context.newPage();
  await kds.page.goto(`${origin("admin")}/kds/pair`);
  await kds.page.getByLabel("Pairing code").fill(await deviceCode("kds_display", `Pos pass ${stamp}`));
  await kds.page.getByRole("button", { name: "Pair screen" }).click();
  await expect(kds.page).toHaveURL(`${origin("admin")}/kds`);
  await kds.page.getByRole("button", { name: "Tap to start" }).click();
  till = { context: await browser.newContext(), page: undefined as unknown as Page };
  till.page = await till.context.newPage();
});

test.afterAll(async () => {
  // So that `pnpm db:clean-test` knows this suite's customer.
  await sql(
    "update public.customers set email = 'till-caller@example.test' where full_name = 'Till Caller' and email is null",
  );
  await restoreHours?.();
  // The run's open orders are cancelled the staff's way, so the Dashboard's figures do not climb.
  await cancelOpenOrders("d.name = $1", [`Till ${stamp}`]);
  await returnStock(stamp);
  await sql("update public.division_locations set auto_accept_pos = $2 where id = $1", [id("a0c1"), autoAcceptPos]);
  await till?.context.close();
  await kds?.context.close();
  await revokeDevices(stamp);
});

test("a device that is not a till cannot sell; a till pairs with its own code only", async () => {
  const page = till.page;
  await signInStaff(page, "pos", "unified");
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/`);
  await expect(page.getByRole("heading", { name: "This device is not a till" })).toBeVisible();

  await page.getByRole("button", { name: "Enter till code" }).click();
  await expect(page).toHaveURL(`${origin("pos")}/pair`);
  await page.getByLabel("Pairing code").fill(await deviceCode("kds_display", `Wrong ${stamp}`));
  await page.getByRole("button", { name: "Pair till" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "for a Kitchen display, not a till" })).toBeVisible();
  // R-50: the wrong-kind attempt spends nothing: the display is still waiting for its own code.
  const wrong = await sql(`select d.status::text as status, d.paired_at from public.devices d where d.name = $1`, [
    `Wrong ${stamp}`,
  ]);
  expect(wrong.rows[0]).toEqual({ status: "pending_pairing", paired_at: null });

  await page.getByLabel("Pairing code").fill(await deviceCode("pos_terminal", `Till ${stamp}`));
  await page.getByRole("button", { name: "Pair till" }).click();
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
  await expect(account(page, "Ama Unified")).toHaveAccessibleName(new RegExp(`Till ${stamp}$`));
  // The rail: All and five categories, however many there are; any other is found by its name.
  const rail = page.getByRole("navigation", { name: "Menu categories" });
  const categories = rail.getByRole("listitem").getByRole("button");
  await expect(categories).toHaveCount(6);
  await page.getByRole("radio", { name: "Kitchen" }).click();
  await expect(categories).toHaveCount(6);
  await expect(rail.getByRole("button", { name: "Soups" })).toHaveCount(0);
  await page.getByLabel("Scan or search an item").fill("soups");
  await expect(page.getByRole("button", { name: /Goat Light Soup/ })).toBeVisible();
  await page.getByLabel("Scan or search an item").fill("");
  await page.getByRole("radio", { name: "All", exact: true }).click();
  // A product is not marked as Kitchen or Store, in the view that shows both.
  await expect(page.locator("[data-division=store]").first()).toBeVisible();
  await expect(page.locator("[data-division]").getByText(/^(Kitchen|Store)$/)).toHaveCount(0);
  const cookie = (await till.context.cookies(`${origin("pos")}/`)).find((c) => c.name === "mk-device");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.path).toBe("/");
  expect(cookie?.sameSite).toBe("Strict");
});

let mixed: { id: string; number: string };

test("an item with choices opens one window: size, options, a note and the quantity", async () => {
  const page = till.page;
  await page.getByRole("button", { name: /Jollof Rice.*from/ }).click();
  const dialog = page.getByRole("dialog", { name: "Jollof Rice" });
  const box = await dialog.boundingBox();
  // The usual choices are made already, so one tap adds the usual dish.
  // Sizes and prices are read from the window: the menu is the owner's to change in Admin.
  const cents = async (choice: RegExp) =>
    Math.round(
      Number(/\$([\d.]+)/.exec(await dialog.locator("label").filter({ hasText: choice }).innerText())![1]) * 100,
    );
  const dollars = (value: number) => `$${(value / 100).toFixed(2)}`;
  await expect(
    dialog.getByRole("button", { name: `Add to Order · ${dollars(await cents(/^Regular/))}` }),
  ).toBeEnabled();
  // The first two sizes stand beside each other, and a row of them fills the window.
  const sizes = await Promise.all(
    (await dialog.getByRole("group", { name: "Size" }).locator("label").all()).map((label) => label.boundingBox()),
  );
  const row = sizes.filter((size) => size!.y === sizes[0]!.y);
  expect(row.length).toBeGreaterThan(1);
  expect(row.reduce((sum, size) => sum + size!.width, 0)).toBeGreaterThan(box!.width * 0.85);

  const total = dollars(2 * ((await cents(/^Large/)) + (await cents(/^Fish/))));
  await dialog.getByRole("radio", { name: /^Large/ }).check();
  await dialog.getByRole("radio", { name: /^Fish/ }).check();
  await dialog.getByRole("button", { name: "Increase" }).click();
  const note = dialog.getByRole("textbox", { name: "Special instructions" });
  await note.fill("No onions");
  await expect(dialog.getByRole("button", { name: `Add to Order · ${total}` })).toBeEnabled();
  // Nothing chosen changes the window's size.
  expect(await dialog.boundingBox()).toEqual(box);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .include("dialog[open]")
    .analyze();
  expect(axe.violations).toEqual([]);
  await note.press("Enter");
  await expect(dialog).toBeHidden();

  // From the cart the same window opens as it was left, and can take the item out.
  const cart = page.getByRole("region", { name: "Order Cart (2)" });
  await expect(cart).toContainText("Large, Fish");
  await expect(cart).toContainText("No onions");
  await cart.getByRole("button", { name: "Jollof Rice", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /^Large/ })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: /^Fish/ })).toBeChecked();
  await expect(note).toHaveValue("No onions");
  await expect(dialog.getByRole("button", { name: `Update Order · ${total}` })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove Jollof Rice" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Order Cart (0)" })).toBeVisible();
});

test("goat meat is sold by weight: the weight is typed, priced per lb and taken off the stock", async () => {
  const page = till.page;
  const goat = `where variant_id = '${id("c0031")}'`;
  const onHand = async () => Number((await sql(`select on_hand from public.inventory_levels ${goat}`)).rows[0].on_hand);
  const before = await onHand();
  const tile = page.getByRole("button", { name: /Goat Meat.*\/ lb/ });
  await expect(tile).toContainText("$8.99/ lb");
  await tile.click();
  const dialog = page.getByRole("dialog", { name: "Goat Meat" });
  const weight = dialog.getByLabel("Weight");
  // The scale's number is all there is to type, so the box is ready for it.
  await expect(weight).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Enter the weight" })).toBeDisabled();
  await weight.fill("999");
  await expect(dialog.getByText(/^Only [\d.]+ lb left\.$/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Add to Order/ })).toBeDisabled();
  await weight.fill("1.53");
  await weight.press("Enter");
  await expect(dialog).toBeHidden();

  // A wrong weight is corrected from the cart.
  const cart = page.getByRole("region", { name: "Order Cart (1)" });
  await cart.getByRole("button", { name: "Weight of Goat Meat, 1.53 lb" }).click();
  await expect(weight).toHaveValue("1.53");
  await weight.fill("1.35");
  await dialog.getByRole("button", { name: "Update Order · $12.14" }).click();
  await expect(cart).toContainText("$8.99 / lb");
  await expect(cart.getByRole("button", { name: "Weight of Goat Meat, 1.35 lb" })).toBeVisible();

  // Groceries a walk-in takes along are paid for before they leave (ADR-096).
  await expect(page.getByRole("button", { name: /^Submit/ })).toHaveCount(0);
  await payAtCheckout(page);
  const { rows } = await sql(
    `select i.quantity::float as quantity, i.unit_of_measure::text as unit, i.line_subtotal_cents::int as cents
     from public.order_items i
     join public.fulfillment_groups g on g.id = i.fulfillment_group_id
     join public.orders o on o.id = g.order_id
     join public.devices d on d.id = o.pos_device_id and d.name = $1
     where i.variant_id = $2`,
    [`Till ${stamp}`, id("c0031")],
  );
  expect(rows).toEqual([{ quantity: 1.35, unit: "lb", cents: 1214 }]);
  expect(await onHand()).toBeCloseTo(before - 1.35, 3);

  // Orders says the weight, not a count. It takes the menu's place exactly; the rest of the till stays.
  const menu = page.getByRole("region", { name: "All items" });
  const place = await menu.boundingBox();
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await expect(menu).toBeHidden();
  expect(await page.getByRole("region", { name: "Orders", exact: true }).boundingBox()).toEqual(place);
  await expect(page.getByRole("region", { name: "Order details" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu categories" })).toBeVisible();
  await page
    .getByRole("button", { name: /Walk-in.*\$12\.14/ })
    .first()
    .click();
  await expect(page.getByRole("listitem").filter({ hasText: "1.35 lb Goat Meat" }).last()).toContainText("$12.14");
  // The order opened in the table's place; Back returns to its line.
  await expect(page.getByRole("list", { name: "Orders" })).toBeHidden();
  await page.getByRole("button", { name: "Back to orders" }).click();
  await expect(page.getByRole("button", { name: /Walk-in.*\$12\.14/ }).first()).toBeFocused();
  await page.getByRole("button", { name: "Close orders" }).click();
});

test("one mixed order: one number, a Kitchen and a Store group, and the Kitchen part on the KDS", async () => {
  const page = till.page;
  const cart = page.getByRole("region", { name: /Order Cart/ });
  // While its price is on the way, a new order never shows the last order's total.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await expect(cart.getByText("Kitchen", { exact: true })).toBeVisible();
  try {
    await expect(cart).toContainText("Working out the total…");
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
  await page.getByRole("button", { name: /Goya Sweet Plantain/ }).click();
  // The two parts leave in different ways, so each says its own.
  await expect(cart.getByText("Kitchen · Pickup", { exact: true })).toBeVisible();
  await expect(cart.getByText("Store · Handed over now", { exact: true })).toBeVisible();
  await page.getByLabel("Order note").fill("Extra napkins");
  // It has groceries, so it is paid for before it leaves; the food goes to the kitchen then.
  const number = await payAtCheckout(page);
  // The Kitchen ticket reaches the screen within 2 seconds (FR-K, M2.6 acceptance).
  await expect(kds.page.getByRole("article", { name: new RegExp(`^Order ${number}\\b`) })).toBeVisible({
    timeout: 2_000,
  });

  const { rows } = await sql(
    `select o.id, o.channel, o.customer_note, o.pos_device_id is not null as on_till,
            array_agg(d.code || ':' || g.method || ':' || g.status order by d.code) as groups
     from public.orders o
     join public.fulfillment_groups g on g.order_id = o.id
     join public.divisions d on d.id = g.division_id
     where o.display_number = $1 and o.placed_at > now() - interval '5 minutes'
     group by o.id`,
    [number],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].channel).toBe("pos");
  expect(rows[0].on_till).toBe(true);
  expect(rows[0].customer_note).toBe("Extra napkins");
  expect(rows[0].groups).toEqual(["kitchen:pickup:accepted", "store:counter_handover:completed"]);
  mixed = { id: rows[0].id, number };
});

test("cash payment with change; the order leaves the unpaid list", async () => {
  // Food only: one tap sends it unpaid, and its card takes the payment when the customer is ready.
  const page = till.page;
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Submit \$/ }).click();
  await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
  const number = (await page
    .locator("strong")
    .filter({ hasText: /^\d{3,}$/ })
    .first()
    .textContent())!.trim();
  await expect(page.getByText("Unpaid · Pay at counter")).toBeVisible();
  await page.getByRole("button", { name: /^Take payment/ }).click();
  const dialog = page.getByRole("region", { name: "Take payment" });
  await dialog.getByRole("button", { name: "$20", exact: true }).click();
  await expect(dialog).toContainText(/Change due\$1\d\.\d\d/);
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/tender-order-side.png` });
  await dialog.getByRole("button", { name: /^Accept/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();
  const { rows } = await sql(
    `select o.payment_status, p.collected_on_device_id is not null as on_till
     from public.orders o join public.payments p on p.order_id = o.id
     where o.display_number = $1 and o.placed_at > now() - interval '5 minutes'`,
    [number],
  );
  expect(rows).toEqual([{ payment_status: "paid", on_till: true }]);
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await page.getByRole("radio", { name: "Unpaid" }).click();
  await expect(page.getByRole("list", { name: "Orders" })).not.toContainText(number);
  await page.getByRole("button", { name: "Close orders" }).click();
});

test("items added to an open order go as an add-on: its own ticket, marked on the KDS", async () => {
  // M3.7, ADR-080: the mixed order's Kitchen part is still open, so it takes an add-on.
  const page = till.page;
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await page
    .getByRole("list", { name: "Orders" })
    .getByRole("button", { name: new RegExp(`^${mixed.number}\\b`) })
    .click();
  await page.getByRole("button", { name: "Add items" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Adding to order ${mixed.number}` })).toBeVisible();
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await expect(page.getByRole("radiogroup", { name: "Order type" })).toHaveCount(0);
  await page.getByRole("button", { name: new RegExp(`^Add to ${mixed.number}`) }).click();
  await expect(page.getByRole("heading", { name: `Add-on to ${mixed.number} sent` })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Adding to order" })).toHaveCount(0);
  await expect(kds.page.getByRole("article", { name: new RegExp(`add-on to ${mixed.number}\\b`) })).toBeVisible({
    timeout: 2_000,
  });
  const { rows } = await sql(
    `select a.related_order_id, a.display_number <> $2 as own_number, a.payment_status
     from public.orders a where a.related_order_id = $1`,
    [mixed.id, mixed.number],
  );
  expect(rows).toEqual([{ related_order_id: mixed.id, own_number: true, payment_status: "unpaid" }]);
});

test("customer, pickup and order type are typed above the menu; a returning number finds its customer", async () => {
  const page = till.page;
  // Unique to this run, and never a real number (555).
  const phone = `713555${String(Date.now()).slice(-4)}`;
  const typed = `(713) 555-${phone.slice(-4)}`;
  const customers = async () =>
    (await sql("select id, full_name from public.customers where phone_e164 = $1", [`+1${phone}`])).rows;
  await sql("delete from public.customers where phone_e164 = $1 and full_name like 'Till Caller%'", [`+1${phone}`]);

  const row = page.getByRole("region", { name: "Order details" });
  const name = row.getByLabel("Customer name");
  const phoneBox = row.getByRole("combobox", { name: "Phone" });
  const search = page.getByLabel("Scan or search an item");
  await expect(row.getByRole("button", { name: "Pickup time: not chosen" })).toHaveText("Pickup time");
  // The search takes the cursor back after a click, never from a field or from the keyboard.
  await row.getByRole("radio", { name: "Call-in" }).click();
  await expect(search).toBeFocused();
  await row.getByRole("radio", { name: "Walk-in" }).click();
  await expect(search).toBeFocused();
  await row.getByRole("radio", { name: "Walk-in" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(row.getByRole("radio", { name: "Call-in" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");

  // The keyboard alone: name, phone, then the item; Enter moves on, and adds the first match.
  await name.click();
  await name.fill("Till Caller");
  await name.press("Enter");
  await expect(phoneBox).toBeFocused();
  await phoneBox.fill(phone);
  await phoneBox.press("Enter");
  await expect(search).toBeFocused();
  await expect(phoneBox).toHaveValue(typed);
  await search.fill("bottled w");
  await search.press("Enter");
  await expect(search).toHaveValue("");
  await expect(page.getByRole("region", { name: "Order Cart (1)" })).toContainText("Bottled Water");
  await row.getByRole("radio", { name: "Call-in" }).click();

  // A pickup more than two days ahead, as catering orders need.
  await row.getByRole("button", { name: /^Pickup time/ }).click();
  const picker = page.getByRole("dialog", { name: "Pickup" });
  const use = picker.getByRole("button", { name: "Use time" });
  const box = await picker.boundingBox();
  await expect(picker.getByRole("button", { name: "ASAP", pressed: true })).toBeVisible();
  // Another day asks for its own time, and the window keeps its size.
  await picker.getByRole("button", { name: "Tomorrow" }).click();
  await expect(use).toBeDisabled();
  await picker.getByRole("group", { name: "Pickup date" }).getByRole("button", { disabled: false }).nth(3).click();
  await expect(use).toBeDisabled();
  expect(await picker.boundingBox()).toEqual(box);
  const pickerAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .include("dialog[open]")
    .analyze();
  expect(pickerAxe.violations).toEqual([]);
  await picker.getByRole("group", { name: "Pickup time" }).getByRole("button").first().click();
  await use.click();
  await expect(picker).toBeHidden();
  await expect(row.getByRole("button", { name: /^Pickup time: \w{3}, \w{3} \d+, \d+:\d\d [AP]M$/ })).toBeVisible();

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .include("section[aria-label='Order details']")
    .analyze();
  expect(axe.violations).toEqual([]);

  // Store items go on a phone order too: both parts are collected together (ADR-094).
  const cart = page.getByRole("region", { name: /Order Cart/ });
  const plantain = page.getByRole("button", { name: /Goya Sweet Plantain/ });
  await plantain.click();
  await expect(cart.getByText("Store", { exact: true })).toBeVisible();
  await expect(cart.getByText("Pickup", { exact: true })).toBeVisible();
  await expect(cart).not.toContainText("Handed over now");

  // A refused code says so under its field, and stays out of the cart afterwards.
  await page.getByRole("button", { name: /^Extras/ }).click();
  const extras = page.getByRole("dialog", { name: "Extras" });
  const size = await extras.boundingBox();
  await extras.getByLabel("Promo code").fill("NOPE99");
  await extras.getByRole("button", { name: "Apply" }).click();
  await expect(extras.getByText("This code is not valid.")).toBeVisible();
  expect(await extras.boundingBox()).toEqual(size);
  const extrasAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .include("dialog[open]")
    .analyze();
  expect(extrasAxe.violations).toEqual([]);
  await extras.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("This code is not valid.")).toHaveCount(0);

  // A phone order without a name is not sent: Submit says why, and the field is marked.
  // The window that just closed hands the keyboard back a moment later, which can take the deletion.
  await expect(async () => {
    await name.fill("");
    await expect(name).toHaveValue("", { timeout: 500 });
  }).toPass();
  const submit = page.getByRole("button", { name: /^Submit/ });
  await submit.click();
  await expect(page.getByText("A call-in order needs the customer's name and phone number.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  expect(await customers()).toHaveLength(0);
  await name.fill("Till Caller");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await submit.click();
  await expect(page.getByRole("heading", { name: /^Order sent/ })).toBeVisible();
  await expect(name).toHaveValue("");
  expect(await customers()).toHaveLength(1);
  const first = await sql(
    `select o.channel, g.label, g.method, g.status, g.scheduled_for > now() + interval '2 days' as ahead,
            count(*) over (partition by g.scheduled_for)::int as together
     from public.orders o join public.fulfillment_groups g on g.order_id = o.id
     join public.customers c on c.id = o.customer_id where c.phone_e164 = $1 order by g.label`,
    [`+1${phone}`],
  );
  const later = { channel: "phone", method: "pickup", status: "held", ahead: true, together: 2 };
  expect(first.rows).toEqual([
    { ...later, label: expect.stringMatching(/-K$/) },
    { ...later, label: expect.stringMatching(/-S$/) },
  ]);
  // Days ahead: the kitchen screen shows it only from 4 hours before its start (ADR-056).
  await expect(kds.page.getByText(first.rows[0].label)).toHaveCount(0);

  // Next time the number alone brings the name back, and no second record is made.
  await phoneBox.fill(phone);
  await expect(name).toHaveValue("Till Caller");
  await expect(row.getByRole("img", { name: "Saved customer" })).toBeVisible();
  await search.fill("bottled w");
  await search.press("Enter");
  await row.getByRole("radio", { name: "Call-in" }).click();
  await plantain.click();
  await submit.click();
  await expect(page.getByRole("heading", { name: /^Order sent/ })).toBeVisible();
  expect(await customers()).toHaveLength(1);
  // As soon as possible: the kitchen has its ticket at once, with its own item only.
  const { rows } = await sql(
    `select o.display_number as number from public.orders o join public.customers c on c.id = o.customer_id
     where c.phone_e164 = $1 order by o.placed_at desc limit 1`,
    [`+1${phone}`],
  );
  const ticket = kds.page.getByRole("article", { name: `Order ${rows[0].number}, Till C.` });
  await expect(ticket).toContainText("WATER", { timeout: 2_000 });
  await expect(ticket).toContainText("Store part: 1 item");
  await expect(ticket).not.toContainText("Plantain");
});

let unpaid: string;

test("a Kitchen-only cashier sees only Kitchen items on the same till", async () => {
  const page = till.page;
  await page.getByRole("button", { name: "Close and start a new order" }).click();
  await signOut(page, "Ama Unified");
  await openRegister(page, "kcashier");
  await expect(page.getByRole("radiogroup", { name: "Division" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Goya Sweet Plantain/ })).toHaveCount(0);
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Submit/ }).click();
  await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
  unpaid = (await page
    .locator("strong")
    .filter({ hasText: /^\d{3,}$/ })
    .first()
    .textContent())!.trim();

  // A cashier voids only with a manager's approval at the till (M2.8, ADR-062).
  await page.getByRole("button", { name: "Close and start a new order" }).click();
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Submit/ }).click();
  await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
  const second = (await page
    .locator("strong")
    .filter({ hasText: /^\d{3,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByRole("button", { name: "View Order" }).click();
  await page.getByRole("button", { name: "Void order" }).click();
  const dialog = page.getByRole("dialog", { name: `Void order ${second}?` });
  await dialog.getByLabel("Reason").fill("Rang up twice");
  await dialog.getByLabel("Manager username").fill("psuper");
  await dialog.getByRole("textbox", { name: "Manager password" }).fill("not-the-password");
  await dialog.getByRole("button", { name: "Approve and void" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("That username or password is not right.");
  await dialog.getByRole("textbox", { name: "Manager password" }).fill(DEV_PASSWORD);
  await dialog.getByRole("button", { name: "Approve and void" }).click();
  await expect(dialog).toBeHidden();
  const { rows } = await sql(
    `select o.payment_status, e.note from public.orders o
       join public.order_events e on e.order_id = o.id and e.event_type = 'voided'
      where o.display_number = $1 and o.placed_at > now() - interval '5 minutes'`,
    [second],
  );
  expect(rows).toEqual([{ payment_status: "voided", note: "Rang up twice (approved by Abena Supervisor)" }]);
  await page.getByRole("button", { name: "Close orders" }).click();
});

test("past the last-order time a manager approves the order first, or a supervisor confirms it (FR-P-13)", async () => {
  const page = till.page;
  const overrides = async () =>
    (
      await sql(
        `select count(*)::int as n from public.order_events e join public.orders o on o.id = e.order_id
         join public.devices d on d.id = o.pos_device_id
         where e.event_type = 'cutoff_overridden' and d.name = $1`,
        [`Till ${stamp}`],
      )
    ).rows[0].n;
  const water = page.getByRole("button", { name: /Bottled Water/ }).first();
  await afterLastOrders(async () => {
    await page.reload();
    await water.click();
    await expect(page.getByText("Makola Kitchen is past its last-order time.")).toBeVisible();
    await page.getByRole("button", { name: "Manager approval" }).click();
    const dialog = page.getByRole("dialog", { name: "Approve a late order" });
    await dialog.getByLabel("Manager username").fill("psuper");
    await dialog.getByRole("textbox", { name: "Manager password" }).fill(DEV_PASSWORD);
    await dialog.getByRole("button", { name: "Approve" }).click();
    // Only now is there a total to read out.
    await page.getByRole("button", { name: /^Submit \$/ }).click();
    await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
    expect(await overrides()).toBe(1);

    await signOut(page, "Kofi Cashier");
    await openRegister(page, "psuper");
    await water.click();
    await page.getByRole("button", { name: /^Submit \$/ }).click();
    const confirm = page.getByRole("dialog", { name: "Past the last-order time" });
    await expect(confirm).toBeVisible();
    expect(await overrides()).toBe(1);
    await confirm.getByRole("button", { name: "Yes, submit" }).click();
    await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
    expect(await overrides()).toBe(2);
  });
  await page.reload();
});

test("a supervisor voids the unpaid order; its Kitchen part is cancelled", async () => {
  const page = till.page;
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await page.getByRole("radio", { name: "Unpaid" }).click();
  await page
    .getByRole("list", { name: "Orders" })
    .getByRole("button", { name: new RegExp(`^${unpaid}\\b`) })
    .click();
  await page.getByRole("button", { name: "Void order" }).click();
  const dialog = page.getByRole("dialog", { name: `Void order ${unpaid}?` });
  await dialog.getByLabel("Reason").fill("Customer left");
  await dialog.getByRole("button", { name: "Void order" }).click();
  await expect(dialog).toBeHidden();
  const { rows } = await sql(
    `select o.payment_status, g.status, g.cancel_reason
     from public.orders o join public.fulfillment_groups g on g.order_id = o.id
     where o.display_number = $1 and o.placed_at > now() - interval '5 minutes'`,
    [unpaid],
  );
  expect(rows).toEqual([{ payment_status: "voided", status: "cancelled", cancel_reason: "Voided: Customer left" }]);
  await page.getByRole("button", { name: "Close orders" }).click();
});

test("after the idle minutes the register locks; only the cashier's password opens it", async () => {
  const page = till.page;
  const water = page.getByRole("button", { name: /Bottled Water/ }).first();
  await water.click();
  await expect(page.getByRole("region", { name: /Order Cart/ })).toContainText("Bottled Water");
  // Ten idle minutes, without waiting them out: the server's clock decides.
  await sql(
    `update private.staff_sessions s set pos_active_at = now() - interval '11 minutes'
     from auth.sessions a, public.staff_members m
     where a.id = s.session_id and m.auth_user_id = a.user_id and m.username = 'psuper' and s.app = 'pos'`,
  );
  // The register notices on its next touch: this tap, or its own heartbeat if that comes first.
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  const lock = page.getByRole("dialog", { name: "Abena Supervisor" });
  await expect(lock).toBeVisible();
  await lock.getByRole("textbox", { name: "Password" }).fill("not-the-password");
  await lock.getByRole("button", { name: "Unlock" }).click();
  await expect(lock).toContainText("That password is not right.");
  await lock.getByRole("textbox", { name: "Password" }).fill(DEV_PASSWORD);
  await lock.getByRole("button", { name: "Unlock" }).click();
  await expect(lock).toBeHidden();
  // The cart was kept under the lock, and the server quotes it again.
  await expect(page.getByRole("region", { name: /Order Cart/ })).toContainText("Bottled Water");
  await expect(page.getByRole("button", { name: /^Submit/ })).toBeEnabled();
});

test("a manager signs in on a till and stays on it, with their own division's items (ADR-087)", async () => {
  // `smanager`, whom `store-admin` uses too: never run the two at once.
  const clearAuthenticator = () =>
    sql(
      "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'smanager')",
    );
  const page = till.page;
  await signOut(page, "Abena Supervisor");
  await clearAuthenticator();
  try {
    await signInStaff(page, "pos", "smanager");
    await expect(page).toHaveURL(/\/mfa/);
    await page.getByRole("button", { name: "Set up authenticator app" }).click();
    const secret = (await page
      .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
      .first()
      .textContent())!.trim();
    await page.getByLabel("Authenticator code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
    // Admin is theirs too, but this is a till: the register opens.
    await expect(page).toHaveURL(`${origin("pos")}/?division=store`);
    await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Goya Sweet Plantain/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Jollof Rice/ })).toHaveCount(0);
  } finally {
    await clearAuthenticator();
  }
});
