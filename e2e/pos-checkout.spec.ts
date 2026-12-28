import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";
import { cancelOpenOrders } from "./order-helpers";

/**
 * Checkout on the till (ADR-096): scanning, the shared cart, waiting sales, and a sale saved
 * together with its payment. A scanner is a keyboard, so a scan here is typed keys and Enter.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
/** Two packs with barcodes for this run only: a 12-digit UPC, stored with 13 digits, and an EAN. */
const PLANTAIN = "0036000291452";
const CHIN_CHIN = "4006381333931";
let context: BrowserContext;
let page: Page;
let restoreHours: () => Promise<void>;

/** `MAKOLA_SHOTS=<folder>` keeps a picture of each step, to look at the design. */
const shot = async (name: string) => {
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/${name}.png` });
};

const scan = async (code: string) => {
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
};
const items = () => page.getByRole("list", { name: "Items" }).getByRole("listitem");
const pad = (key: string) => page.getByRole("button", { name: key, exact: true });
const press = async (keys: string) => {
  for (const key of keys) await pad(key === "." ? "Point" : key).click();
};
const pay = () => page.getByRole("region", { name: "Payment", exact: true });
const tender = () => page.getByRole("button", { name: /^Tender\b/ });
/** The tender window (ADR-109); pos-tender.spec tests it for itself. */
const money = () => page.getByRole("region", { name: "Take payment" });
const accept = () => money().getByRole("button", { name: /^Accept/ });
const side = (name: "Order" | "Checkout") =>
  page.getByRole("radiogroup", { name: "Till side" }).getByRole("radio", { name });
const orders = async () =>
  (
    await sql(
      `select o.id, o.display_number as number, o.payment_status, o.total_cents::int as total,
              (select array_agg(p.method || ':' || p.amount_cents || ':' || coalesce(p.change_cents::text, '-'))
               from public.payments p where p.order_id = o.id) as payments,
              (select array_agg(d.code || ':' || g.status order by d.code) from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id where g.order_id = o.id) as groups
       from public.orders o join public.devices d on d.id = o.pos_device_id
       where d.name = $1 order by o.placed_at`,
      [`Till ${stamp}`],
    )
  ).rows;
const axe = async () =>
  expect(
    (await new AxeBuilder({ page }).setLegacyMode().withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze())
      .violations,
  ).toEqual([]);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  restoreHours = await openAllDay([id("a0c1"), id("a0c2")]);
  await sql("update public.product_variants set barcode = $2 where id = $1", [id("c0091"), PLANTAIN]);
  await sql("update public.product_variants set barcode = $2 where id = $1", [id("c00a1"), CHIN_CHIN]);
  context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  page = await context.newPage();
  await signInStaff(page, "pos", "unified");
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/pair`);
  await page.getByLabel("Pairing code").fill(await deviceCode("pos_terminal", `Till ${stamp}`));
  await page.getByRole("button", { name: "Pair till" }).click();
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
});

test.afterAll(async () => {
  await sql("update public.product_variants set barcode = null where id = any($1::uuid[])", [
    [id("c0091"), id("c00a1")],
  ]);
  await restoreHours?.();
  // The run's open orders are cancelled the staff's way, so the Dashboard's figures do not climb.
  await cancelOpenOrders("d.name = $1", [`Till ${stamp}`]);
  await returnStock(stamp);
  await context?.close();
  await revokeDevices(stamp);
});

test("the till remembers its side, and Checkout lists no products", async () => {
  await expect(async () => {
    await side("Checkout").click({ timeout: 2_000 });
    await expect(side("Checkout")).toBeChecked({ timeout: 2_000 });
  }).toPass();
  await expect(page.getByText("Scan the first item")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Scan the first item")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Scan or search an item" })).toBeFocused();
  await expect(pay()).toContainText("Total$0.00");
  await expect(tender()).toBeDisabled();
  await shot("checkout-empty");
  await axe();
});

test("the top bar is the same on both sides, at every size", async () => {
  const bar = async () => ({
    side: await page.getByRole("radiogroup", { name: "Till side" }).boundingBox(),
    search: await page.getByRole("textbox", { name: "Scan or search an item" }).boundingBox(),
    orders: await page.getByRole("button", { name: /^Orders(,|$)/ }).boundingBox(),
    account: await page.getByRole("button", { name: /^Ama Unified/ }).boundingBox(),
  });
  for (const [width, height] of [
    [1024, 768],
    [1280, 640],
    [1920, 1080],
    [768, 1024],
    [390, 844],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await side("Checkout").click();
    const checkout = await bar();
    await side("Order").click();
    await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
    expect(await bar(), `${width}px`).toEqual(checkout);
    await shot(`order-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await axe();

  // The cashier is a circle: the name shows on hover, and in the menu for a touch screen.
  const who = page.getByRole("button", { name: /^Ama Unified/ });
  const card = page.locator("[class*='whoCard']");
  await expect(who).toHaveText(/^AU/);
  await expect(card).toHaveCSS("opacity", "0");
  await who.hover();
  await expect(card).toHaveCSS("opacity", "1");
  await expect(card).toHaveText(`Ama UnifiedTill ${stamp}`);
  await shot("cashier-hover");
  await who.click();
  await expect(page.getByRole("menuitem", { name: `Ama Unified · Till ${stamp}` })).toBeDisabled();
  await expect(card).toHaveCSS("opacity", "0");
  await shot("cashier-menu");
  await page.keyboard.press("Escape");
  await page.mouse.move(0, 400);

  // The same box finds and scans on the Order side, also right after the switch was tapped.
  await side("Order").focus();
  await page.keyboard.type(PLANTAIN);
  await page.keyboard.press("Enter");
  const cart = page.getByRole("region", { name: /Order Cart/ });
  await expect(cart).toContainText("Goya Sweet Plantain");
  await scan("12345670");
  await expect(page.getByText("No item has the barcode 12345670.")).toBeVisible();
  await cart.getByRole("button", { name: /Remove/ }).click();
  await side("Checkout").click();
  await expect(page.getByText("Scan the first item")).toBeVisible();
});

test("the sidebar is the Order side's own; a category opens over the sale and closes again", async () => {
  const rail = page.getByRole("navigation", { name: "Menu categories" });
  const look = async () => ({ box: await rail.boundingBox(), words: await rail.innerText() });
  await side("Order").click();
  await page.getByRole("radio", { name: "All", exact: true }).click();
  const onOrder = await look();
  await side("Checkout").click();
  expect(await look()).toEqual(onOrder);
  // The sale is on the screen, so nothing in the sidebar is chosen.
  await expect(rail.getByRole("button", { pressed: true })).toHaveCount(0);

  const drinks = rail.getByRole("button", { name: "Drinks" });
  await drinks.click();
  await expect(drinks).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Drinks" })).toBeVisible();
  await shot("checkout-category");
  await axe();
  await drinks.click();
  await expect(page.getByText("Scan the first item")).toBeVisible();
  await expect(rail.getByRole("button", { pressed: true })).toHaveCount(0);

  // An item with choices says where it goes: a sale here, an order on the Order side.
  const opened = async (label: RegExp) => {
    await page.getByRole("button", { name: /Jollof Rice.*from/ }).click();
    const dialog = page.getByRole("dialog", { name: "Jollof Rice" });
    await expect(dialog.getByRole("button", { name: label })).toBeEnabled();
    await shot(`options-${label.source.slice(-4)}`);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  };
  await rail.getByRole("button", { name: "All", exact: true }).click();
  await opened(/^Add to Sale/);
  await rail.getByRole("button", { name: "All", exact: true }).click();
  await side("Order").click();
  await opened(/^Add to Order/);
  await side("Checkout").click();
  await expect(page.getByText("Scan the first item")).toBeVisible();
});

test("a scan adds its item wherever the cashier last tapped; an unknown code says so", async () => {
  await scan(PLANTAIN);
  await expect(items()).toHaveCount(1);
  await expect(items().first()).toContainText("Goya Sweet Plantain");
  // Twice, and as the scanner may send it: 12 digits.
  await scan(PLANTAIN.slice(1));
  await expect(
    page.getByRole("button", { name: /^Type the quantity of Goya Sweet Plantain Strips, 2$/ }),
  ).toBeVisible();
  await scan(CHIN_CHIN);
  await expect(items()).toHaveCount(2);
  await expect(items().first()).toContainText("Peace Chin Chin");
  // The last thing tapped is a button: the next scan still goes to the box, and moves its line up.
  await page.getByRole("button", { name: "One more Peace Chin Chin" }).click();
  await scan(PLANTAIN);
  await expect(items().first()).toContainText("Goya Sweet Plantain");
  await expect(page.getByRole("button", { name: "Type the quantity of Peace Chin Chin, 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Type the quantity of Goya.*, 3$/ })).toBeVisible();

  const before = await pay().boundingBox();
  await scan("12345670");
  await expect(pay().getByRole("status")).toHaveText("No item has the barcode 12345670.");
  await shot("checkout-unknown");
  expect(await pay().boundingBox()).toEqual(before);
  await expect(items()).toHaveCount(2);
});

test("the keypad types a quantity and a weight, and shows what the weight costs", async () => {
  await page.getByRole("button", { name: /^Type the quantity of Goya/ }).click();
  await expect(pad("Point")).toBeDisabled();
  await expect(tender()).toBeDisabled();
  await press("12");
  await pad("Done").click();
  await expect(page.getByRole("button", { name: /^Type the quantity of Goya.*, 12$/ })).toBeVisible();
  // The last one goes with a bin in the minus's place.
  await page.getByRole("button", { name: "One less Peace Chin Chin" }).click();
  await page.getByRole("button", { name: "Remove Peace Chin Chin" }).click();
  await expect(items()).toHaveCount(1);

  // Searched by name, as Goat Meat has no barcode.
  await page.keyboard.type("goat meat");
  await expect(page.getByRole("region", { name: "Results for “goat meat”" })).toBeVisible();
  await page.keyboard.press("Enter");
  await press("999");
  await expect(pay().getByRole("status")).toHaveText(/^Only [\d.]+ lb left\.$/);
  await shot("checkout-weight");
  await expect(pad("Done")).toBeDisabled();
  for (let n = 0; n < 3; n += 1) await pad("Delete the last digit").click();
  await press("1.35");
  await expect(pay().getByRole("status")).toHaveText("Price $12.14");
  await pad("Done").click();
  await expect(items().first()).toContainText("$12.14");
  await page.getByRole("button", { name: "Weight of Goat Meat, 1.35 lb" }).click();
  await press("1.5");
  await pad("Done").click();
  await expect(page.getByRole("button", { name: "Weight of Goat Meat, 1.50 lb" })).toBeVisible();

  await page.getByRole("button", { name: "All", exact: true }).click();
  await page
    .getByRole("region", { name: "All items" })
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  // Nothing is paid on the total of a moment ago: the button waits for this cart's own.
  await expect(tender()).toBeDisabled();
  await expect(items().first()).toContainText("Bottled Water");
  await expect(tender()).toBeEnabled();
  const cents = (text: string | null) => Math.round(Number(/\$([\d,.]+)\s*$/.exec(text!)![1]!.replace(/,/g, "")) * 100);
  let sum = 0;
  for (const price of await items().locator('[class*="price"] > :first-child').allTextContents()) sum += cents(price);
  expect(cents(await pay().locator("dd").first().textContent())).toBe(sum);
  await shot("checkout-items");
  await axe();
});

test("each side has its own cart; an order with groceries moves to Checkout as a sale of its own", async () => {
  // Checkout's sale stays where it is while an order is taken, and the switch says it waits (ADR-158).
  const cart = page.getByRole("region", { name: /Order Cart/ });
  const bar = await page.getByRole("radiogroup", { name: "Till side" }).boundingBox();
  await side("Order").click();
  await expect(cart).toContainText("Tap an item to start the order.");
  await expect(side("Checkout")).toHaveAccessibleName(/^Checkout, \d+ items waiting$/);
  expect(await page.getByRole("radiogroup", { name: "Till side" }).boundingBox()).toEqual(bar);
  await page.getByLabel("Customer name").fill("Efua");
  await scan(PLANTAIN);
  await expect(cart).toContainText("Goya Sweet Plantain");
  await shot("order-beside-a-sale");

  // Back to the customer at the counter: their sale, and nothing of the order in it.
  await side("Checkout").click();
  await expect(items()).toHaveCount(3);
  await expect(side("Order")).toHaveAccessibleName("Order, 1 item waiting");
  // And the order goes on where it was.
  await side("Order").click();
  await expect(page.getByLabel("Customer name")).toHaveValue("Efua");
  await expect(cart).toContainText("Goya Sweet Plantain");

  // Groceries in a walk-in order are paid for before they leave: there is no Submit.
  await expect(page.getByRole("button", { name: /^Submit/ })).toHaveCount(0);
  await cart.getByRole("button", { name: /^Checkout \$/ }).click();
  await expect(side("Checkout")).toBeChecked();
  await expect(items()).toHaveCount(1);
  await expect(items().first()).toContainText("Goya Sweet Plantain");
  await expect(page.getByRole("group", { name: "Sales" }).getByRole("button", { name: /^Sale \d/ })).toHaveCount(2);
  await side("Order").click();
  await expect(cart).toContainText("Tap an item to start the order.");
  await expect(page.getByLabel("Customer name")).toHaveValue("");
  await side("Checkout").click();
  await page.getByRole("button", { name: "Clear sale 2" }).click();
  await page.getByRole("button", { name: "Clear sale", exact: true }).click();
  await expect(items()).toHaveCount(0);

  // Another customer's sale waits in the tabs.
  await scan(CHIN_CHIN);
  await expect(items()).toHaveCount(1);
  await page.getByRole("button", { name: /^Sale 1/ }).click();
  await expect(items()).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^Sale 2/ })).toContainText("On hold");
});

test("cash shows the change as it is tapped, and Accept saves the sale with its payment", async () => {
  await expect(tender()).toBeEnabled();
  const total = Math.round(Number((await pay().locator("dd").last().textContent())!.replace(/[$,]/g, "")) * 100);
  await tender().click();
  // Enough $100 notes for it, whatever the prices of the day make the total.
  const notes = Math.floor(total / 10000) + 1;
  const given = notes * 10000;
  for (let n = 0; n < notes; n += 1) {
    await money()
      .getByRole("button", { name: /^\$100\b/ })
      .click();
  }
  await expect(money()).toContainText(`Change due$${((given - total) / 100).toFixed(2)}`);
  await shot("checkout-cash");
  expect(await orders()).toHaveLength(0);
  await accept().click();

  const change = page.getByRole("region", { name: "Change" });
  await expect(change).toContainText(`$${((given - total) / 100).toFixed(2)}`);
  await expect(change).toContainText(`Cash $${(given / 100).toFixed(2)}`);
  const paid = page.getByRole("region", { name: "Sale paid" });
  await expect(paid).toContainText("In the kitchen");
  await shot("checkout-change");
  const [sold] = await orders();
  expect(sold).toMatchObject({ payment_status: "paid", total, payments: [`cash:${total}:${given - total}`] });
  expect(sold.groups).toHaveLength(2);
  expect(sold.groups[1]).toBe("store:completed");
  await expect(paid.getByRole("heading")).toHaveText(`Sale ${sold.number}`);
  await axe();

  // The next scan is the next customer; the other sale still waits.
  await scan(PLANTAIN);
  await expect(items()).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Sale 2/ })).toContainText("On hold");
  await page.getByRole("button", { name: "Clear sale 1" }).click();
  await page.getByRole("dialog", { name: "Clear this sale?" }).getByRole("button", { name: "Clear sale" }).click();
  await page.getByRole("button", { name: /^Sale 2/ }).click();
  await expect(items().first()).toContainText("Peace Chin Chin");
});

test("a lost answer never charges twice: the same sale is confirmed on the second tap", async () => {
  // The server saves the sale, but its answer never arrives.
  await tender().click();
  await pad("Exact").click();
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST" || !(route.request().postData() ?? "").includes('"cash"')) {
      return route.continue();
    }
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await accept().click();
  await expect(money()).toContainText("it is never saved twice");
  await page.unrouteAll({ behavior: "wait" });
  expect(lost).toBe(true);
  expect(await orders()).toHaveLength(2);
  // The window keeps what was typed.
  await accept().click();
  await expect(page.getByRole("region", { name: "Change" })).toContainText("$0.00");
  const all = await orders();
  expect(all).toHaveLength(2);
  expect(all[1].payments).toHaveLength(1);
  await page.getByRole("button", { name: "Next customer" }).click();
  await expect(page.getByText("Scan the first item")).toBeVisible();
});

test("a customer is added to the sale, and every till size keeps its buttons on the screen", async () => {
  await scan(PLANTAIN);
  await page.getByRole("button", { name: "Customer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Customer" });
  // A name is enough for a walk-in; pos-customer.spec tests finding and adding a customer.
  await dialog.getByLabel("Find a customer").fill("Kw");
  // A sale here is a walk-in: there is no order type to choose.
  await expect(dialog.getByRole("radiogroup", { name: "Order type" })).toHaveCount(0);
  await dialog.getByLabel("Order note").fill("Leave the bag open");
  await shot("checkout-customer");
  await axe();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Kw", exact: true })).toBeVisible();
  for (const [width, height] of [
    [1024, 768],
    [1280, 640],
    [1920, 1080],
    [768, 1024],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await shot(`checkout-${width}`);
    // Nothing is wider than the screen; on a till, Tender is always in view.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width >= 1024) await expect(tender()).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole("button", { name: "Clear sale 1" }).click();
  await page.getByRole("dialog", { name: "Clear this sale?" }).getByRole("button", { name: "Clear sale" }).click();
  await expect(page.getByRole("button", { name: "Customer", exact: true })).toBeVisible();
});

test("a card pays the whole sale in two taps", async () => {
  await scan(PLANTAIN);
  await tender().click();
  await money().getByRole("button", { name: "Card", exact: true }).click();
  await expect(money()).toContainText("Charge the card on the machine first.");
  await accept().click();
  await expect(page.getByRole("region", { name: "Paid", exact: true })).toContainText("Card $");
  const all = await orders();
  expect(all[2]).toMatchObject({ payment_status: "paid", payments: [`card_present:${all[2].total}:-`] });
  await page.getByRole("button", { name: "Next customer" }).click();
});

test("an earlier unpaid order is found in Orders and paid in the same window", async () => {
  await side("Order").click();
  await page.getByRole("radio", { name: "Kitchen" }).click();
  await page
    .getByRole("button", { name: /Bottled Water/ })
    .first()
    .click();
  await page.getByLabel("Customer name").fill("Efua");
  await page.getByRole("button", { name: /^Submit \$/ }).click();
  await expect(page.getByRole("heading", { name: "Order sent to kitchen" })).toBeVisible();
  const waiting = (await orders())[3];
  expect(waiting.payment_status).toBe("unpaid");

  await side("Checkout").click();
  await page.getByRole("button", { name: /^Orders, \d+ unpaid$/ }).click();
  await page
    .getByRole("list", { name: "Orders" })
    .getByRole("button", { name: new RegExp(`^${waiting.number}\\b`) })
    .click();
  await page.getByRole("button", { name: /^Take payment/ }).click();
  await expect(money()).toContainText(`Order ${waiting.number} · Efua`);
  await shot("checkout-earlier-order");
  await axe();
  await money().getByRole("button", { name: "$20", exact: true }).click();
  await accept().click();
  await expect(page.getByRole("region", { name: "Change" })).toContainText(
    `$${((2000 - waiting.total) / 100).toFixed(2)}`,
  );
  expect((await orders())[3]).toMatchObject({
    payment_status: "paid",
    payments: [`cash:${waiting.total}:${2000 - waiting.total}`],
  });
});

test("after closing, groceries are still sold with nobody asked; Kitchen food needs its word (ADR-158)", async () => {
  const note = `Till ${stamp}`;
  await sql(
    `insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
     select unnest($1::uuid[]), (now() at time zone 'America/Chicago')::date, true, $2`,
    [[id("a0c1"), id("a0c2")], note],
  );
  try {
    await page.reload();
    await scan(PLANTAIN);
    await expect(tender()).toBeEnabled();
    await tender().click();
    await expect(money()).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Past the last-order time" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(money()).toBeHidden();
    await page.getByLabel("Scan or search an item").fill("bottled water");
    await page
      .getByRole("button", { name: /Bottled Water.*\$1\.50/ })
      .first()
      .click();
    await expect(page.getByText("Makola Kitchen is past its last-order time.").first()).toBeVisible();
  } finally {
    await sql("delete from public.division_location_special_hours where note = $1", [note]);
  }
  await page.reload();
  await expect(page.getByText("Scan the first item")).toBeVisible();
});

test("the till opens on the side set in Admin; a switch lasts for that sign-in", async () => {
  // Admin → Devices sets it (admin-devices.spec); here the till obeys it.
  await side("Order").click();
  await page.reload();
  await expect(side("Order")).toBeChecked();
  await sql("update public.devices set opens_on = 'checkout' where name = $1", [`Till ${stamp}`]);
  await page.reload();
  await expect(side("Checkout")).toBeChecked();

  // The cashier's own switch is kept through a reload, and ends with the sign-in.
  await expect(async () => {
    await side("Order").click({ timeout: 2_000 });
    await expect(side("Order")).toBeChecked({ timeout: 2_000 });
  }).toPass();
  await page.reload();
  await expect(side("Order")).toBeChecked();
  await expect(async () => {
    await page.getByRole("button", { name: /^Ama Unified/ }).click({ timeout: 2_000 });
    await page.getByRole("menuitem", { name: "Sign out" }).click({ timeout: 2_000 });
  }).toPass();
  await expect(page).toHaveURL(/\/sign-in/);
  await signInStaff(page, "pos", "unified");
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/`);
  await expect(side("Checkout")).toBeChecked();
  await expect(page.getByText("Scan the first item")).toBeVisible();
});
