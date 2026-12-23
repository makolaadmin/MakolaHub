import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";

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
const pay = () => page.getByRole("region", { name: "Payment" });
const side = (name: "Order" | "Checkout") =>
  page.getByRole("group", { name: "Till side" }).getByRole("button", { name });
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
  await returnStock(stamp);
  await context?.close();
  await revokeDevices(stamp);
});

test("the till remembers its side, and Checkout lists no products", async () => {
  await expect(async () => {
    await side("Checkout").click({ timeout: 2_000 });
    await expect(side("Checkout")).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
  }).toPass();
  await expect(page.getByText("Scan the first item")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Scan the first item")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Scan or search an item" })).toBeFocused();
  await expect(pay()).toContainText("Total$0.00");
  await expect(pad("Cash")).toBeDisabled();
  await shot("checkout-empty");
  await axe();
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

test("the keypad types a quantity and a weight; food says when it is cooked", async () => {
  await page.getByRole("button", { name: /^Type the quantity of Goya/ }).click();
  await expect(pad("Point")).toBeDisabled();
  await expect(pad("Cash")).toBeDisabled();
  await press("12");
  await pad("Done").click();
  await expect(page.getByRole("button", { name: /^Type the quantity of Goya.*, 12$/ })).toBeVisible();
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
  // Nothing is paid on the total of a moment ago: the buttons wait for this cart's own.
  await expect(pad("Cash")).toBeDisabled();
  await expect(items().first()).toContainText("Goes to the kitchen when paid");
  await expect(pad("Cash")).toBeEnabled();
  const cents = (text: string | null) => Math.round(Number(/\$([\d,.]+)\s*$/.exec(text!)![1]!.replace(/,/g, "")) * 100);
  let sum = 0;
  for (const price of await items().locator('[class*="price"]').allTextContents()) sum += cents(price);
  expect(cents(await pay().locator("dd").first().textContent())).toBe(sum);
  await shot("checkout-items");
  await axe();
});

test("one cart on both sides; another customer's sale waits", async () => {
  await side("Order").click();
  const cart = page.getByRole("region", { name: /Order Cart/ });
  await expect(cart).toContainText("Goat Meat");
  await expect(cart).toContainText("Bottled Water");
  // Groceries in a walk-in sale are paid for before they leave: there is no Submit.
  await expect(page.getByRole("button", { name: /^Submit/ })).toHaveCount(0);
  await cart.getByRole("button", { name: /^Checkout \$/ }).click();
  await expect(items()).toHaveCount(3);

  await page.getByRole("button", { name: "Hold this sale and start another" }).click();
  await expect(items()).toHaveCount(0);
  await scan(CHIN_CHIN);
  await expect(items()).toHaveCount(1);
  await page.getByRole("button", { name: /^Sale 1/ }).click();
  await expect(items()).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^Sale 2/ })).toContainText("On hold");
});

test("cash shows the change as it is typed, and Cash saves the sale with its payment", async () => {
  await expect(pad("Exact")).toBeEnabled();
  const total = Math.round(Number((await pay().locator("dd").last().textContent())!.replace(/[$,]/g, "")) * 100);
  const size = await pad("7").boundingBox();
  await press("1");
  await expect(pay().getByRole("status")).toContainText("Still to pay");
  await expect(pad("Cash")).toBeDisabled();
  // The largest note it offers, whatever the prices of the day make the total.
  const note = page.getByRole("group", { name: "Cash received" }).getByRole("button", { name: /^\$/ }).last();
  const given = Number((await note.textContent())!.replace(/[$,]/g, "")) * 100;
  expect(given).toBeGreaterThan(total);
  await note.click();
  await expect(pay().getByRole("status")).toContainText(`Change $${((given - total) / 100).toFixed(2)}`);
  expect(await pad("7").boundingBox()).toEqual(size);
  await shot("checkout-cash");
  expect(await orders()).toHaveLength(0);
  await pad("Cash").click();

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
  await page.getByRole("dialog", { name: "Clear this order?" }).getByRole("button", { name: "Clear order" }).click();
  await page.getByRole("button", { name: /^Sale 2/ }).click();
  await expect(items().first()).toContainText("Peace Chin Chin");
});

test("a lost answer never charges twice: the same sale is confirmed on the second tap", async () => {
  // The server saves the sale, but its answer never arrives.
  await expect(pad("Exact")).toBeEnabled();
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || route.request().method() !== "POST" || !(route.request().postData() ?? "").includes('"cash"')) {
      return route.continue();
    }
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await pad("Cash").click();
  await expect(pay().getByRole("status")).toContainText("it is never saved twice");
  await page.unrouteAll({ behavior: "wait" });
  expect(lost).toBe(true);
  expect(await orders()).toHaveLength(2);
  await expect(items()).toHaveCount(1);
  await pad("Cash").click();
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
  await dialog.getByLabel("Customer name").fill("Kwame");
  // A sale here is a walk-in: there is no order type to choose.
  await expect(dialog.getByRole("radiogroup", { name: "Order type" })).toHaveCount(0);
  await dialog.getByLabel("Order note").fill("Leave the bag open");
  await shot("checkout-customer");
  await axe();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Kwame", exact: true })).toBeVisible();
  for (const [width, height] of [
    [1024, 768],
    [1280, 640],
    [1920, 1080],
    [768, 1024],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await shot(`checkout-${width}`);
    // Nothing is wider than the screen; on a till, Cash is always in view.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width >= 1024) await expect(pad("Cash")).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole("button", { name: "Clear sale 1" }).click();
  await page.getByRole("dialog", { name: "Clear this order?" }).getByRole("button", { name: "Clear order" }).click();
  await expect(page.getByRole("button", { name: "Customer", exact: true })).toBeVisible();
});

test("a card sale is recorded once the machine approved it", async () => {
  await scan(PLANTAIN);
  await expect(pad("Exact")).toBeEnabled();
  await pad("Card").click();
  const ask = page.getByRole("dialog", { name: /^Charge \$[\d.]+ on the card machine$/ });
  await ask.getByRole("button", { name: "Go back" }).click();
  expect(await orders()).toHaveLength(2);
  await pad("Card").click();
  await ask.getByRole("button", { name: "Card approved" }).click();
  await expect(page.getByRole("region", { name: "Paid", exact: true })).toContainText("Paid by card");
  const all = await orders();
  expect(all[2]).toMatchObject({ payment_status: "paid", payments: [`card_present:${all[2].total}:-`] });
  await page.getByRole("button", { name: "Next customer" }).click();
});

test("an earlier unpaid order is found in Orders and paid on the same keypad", async () => {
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
  await expect(page.getByRole("heading", { name: `Order ${waiting.number} · Efua` })).toBeVisible();
  await shot("checkout-earlier-order");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await axe();
  await press("20");
  await pad("Cash").click();
  await expect(page.getByRole("region", { name: "Change" })).toContainText(
    `$${((2000 - waiting.total) / 100).toFixed(2)}`,
  );
  expect((await orders())[3]).toMatchObject({
    payment_status: "paid",
    payments: [`cash:${waiting.total}:${2000 - waiting.total}`],
  });
});
