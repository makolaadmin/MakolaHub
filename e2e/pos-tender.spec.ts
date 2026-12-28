import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DEV_PASSWORD, openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";
import { cancelOpenOrders } from "./order-helpers";

/**
 * The tender window (ADR-109): notes, the keypad and the keyboard, one sale paid in several ways,
 * the lock over it, and EBT SNAP, which is on only during its own test.
 */

test.describe.configure({ mode: "serial" });

const stamp = `t${Date.now().toString(36)}`;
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
const tender = () => page.getByRole("button", { name: /^Tender \$/ });
const pay = () => page.getByRole("region", { name: "Take payment" });
const key = (name: string) => pay().getByRole("button", { name, exact: true });
const accept = () => pay().getByRole("button", { name: /^Accept/ });
const type = (name: string) => pay().getByRole("region", { name: "Payment type" }).getByRole("button", { name });
const balance = async () =>
  Math.round(
    Number((await pay().getByRole("status", { name: "Balance due" }).textContent())!.replace(/[$,]/g, "")) * 100,
  );
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
const given = () => pay().getByRole("list", { name: "Tendered" }).getByRole("listitem");
const more = async (name: string) => {
  await key("More").click();
  await page.getByRole("menuitem", { name }).click();
};
const lastSale = async () =>
  (
    await sql(
      `select o.payment_status, o.total_cents::int as total, o.tax_cents::int as tax,
              (select array_agg(concat_ws(':', p.method, p.amount_cents, p.change_cents, p.sent_with, p.reference,
                                         p.receipt_number, p.payer_phone_e164) order by p.method::text)
               from public.payments p where p.order_id = o.id) as payments
       from public.orders o join public.devices d on d.id = o.pos_device_id
       where d.name = $1 order by o.placed_at desc limit 1`,
      [`Till ${stamp}`],
    )
  ).rows[0];
const count = async () =>
  (
    await sql(
      "select count(*)::int as n from public.orders o join public.devices d on d.id = o.pos_device_id where d.name = $1",
      [`Till ${stamp}`],
    )
  ).rows[0].n;
const axe = async () =>
  expect(
    (await new AxeBuilder({ page }).setLegacyMode().withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze())
      .violations,
  ).toEqual([]);
const openWindow = async () => {
  await tender().click();
  await expect(pay()).toBeVisible();
};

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
  const side = page.getByRole("radiogroup", { name: "Till side" }).getByRole("radio", { name: "Checkout" });
  await expect(async () => {
    await side.click({ timeout: 2_000 });
    // The page itself, not only the switch: a click before it is ready is undone.
    await expect(page.getByRole("region", { name: "Sale 1" })).toBeVisible({ timeout: 2_000 });
  }).toPass();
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

test("the payment opens on cash inside the till, and fits every till without scrolling", async () => {
  await scan(PLANTAIN);
  await scan(CHIN_CHIN);
  await expect(tender()).toBeEnabled();
  // The shell and the red button stay where they are; only the page between them changes.
  const shell = async () =>
    Promise.all(
      [page.getByRole("banner"), page.getByRole("navigation", { name: "Menu categories" })].map((part) =>
        part.boundingBox(),
      ),
    );
  const before = await shell();
  const red = await tender().boundingBox();
  await shot("tender-0-checkout");
  await openWindow();
  await expect(type("Cash")).toHaveAttribute("aria-pressed", "true");
  await expect(pay()).toContainText("Sale 1");
  await expect(accept()).toBeDisabled();
  expect(await shell()).toEqual(before);
  expect(await accept().boundingBox()).toEqual(red);
  await key("More").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Split", "Customer", "Discount", "Hold sale"]);
  await shot("tender-1-more");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(pay()).toBeVisible();
  for (const [width, height] of [
    [1024, 768],
    [1280, 640],
    [1280, 800],
    [1920, 1080],
    [768, 1024],
    [390, 844],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await shot(`tender-size-${width}x${height}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width < 1024) continue;
    for (const button of await pay().getByRole("button").all()) await expect(button).toBeInViewport({ ratio: 1 });
  }
  await axe();
});

test("notes add up with their counts, and nothing moves", async () => {
  const total = await balance();
  const places = async () =>
    Promise.all([key("Return"), accept(), key("$5")].map(async (button) => await button.boundingBox()));
  const before = await places();
  await key("$20").click();
  await pay().getByRole("button", { name: "$20, 1 taken" }).click();
  await key("$10").click();
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText("$50.00");
  await expect(given()).toHaveCount(1);
  await expect(pay()).toContainText(`Change due${money(5000 - total)}`);
  expect(await places()).toEqual(before);
  await shot("tender-2-notes");
  await axe();
  await key("Take back the last note").click();
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText("$40.00");
  await key("Keypad").click();
  await shot("tender-3-numbers");
  await axe();
  await key("Clear").click();
  await expect(given()).toHaveCount(0);
  for (const digit of ["5", "0"]) await key(digit).click();
  await key("Percent of the balance").click();
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText(money(Math.round(total / 2)));
  await expect(pay()).toContainText("Still due");
  await shot("tender-4-short");
});

test("the keyboard does it all: a scan is ignored, Space is exact, Enter accepts", async () => {
  await page.keyboard.press("Delete");
  await scan(PLANTAIN);
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText("$0.00");
  expect(await count()).toBe(0);
  const total = await balance();
  await page.keyboard.type("100", { delay: 80 });
  await expect(pay()).toContainText(`Change due${money(10000 - total)}`);
  await page.keyboard.press("Space");
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText(money(total));
  await page.keyboard.press("Escape");
  await expect(pay()).toBeHidden();
  await openWindow();
  await page.keyboard.type("100", { delay: 80 });
  await page.keyboard.press("Enter");
  await expect(pay()).toBeHidden();
  const change = page.getByRole("region", { name: "Change" });
  await expect(change).toContainText(money(10000 - total));
  await expect(change).toContainText("Cash $100.00");
  await shot("tender-5-change");
  expect(await lastSale()).toMatchObject({
    payment_status: "paid",
    total,
    payments: [`cash:${total}:${10000 - total}`],
  });
});

test("one sale, a card, a check and cash: nothing is saved before all of it is covered", async () => {
  await scan(PLANTAIN);
  await scan(PLANTAIN);
  await scan(CHIN_CHIN);
  await scan(CHIN_CHIN);
  await openWindow();
  const total = await balance();
  await type("Card").click();
  await expect(pay().getByRole("status", { name: "Card" })).toHaveText(money(total));
  await page.keyboard.type("999", { delay: 80 });
  await expect(pay()).toContainText("Only cash gives change.");
  await expect(accept()).toBeDisabled();
  await page.keyboard.press("Delete");
  await page.keyboard.type("5", { delay: 80 });
  await accept().click();
  expect(await balance()).toBe(total - 500);
  await expect(given()).toHaveCount(1);
  await type("Check").click();
  // Choosing Check asks for its number and a phone number; what is typed there is not money.
  const check = page.getByRole("dialog", { name: "Check" });
  await expect(check.getByLabel("Check number")).toBeFocused();
  await expect(check.getByRole("button", { name: "Done" })).toBeDisabled();
  await page.keyboard.type("1042");
  await page.keyboard.press("Enter");
  await expect(check.getByLabel("Phone number")).toBeFocused();
  const tall = (await check.boundingBox())!.height;
  await page.keyboard.type("555 0142");
  await page.keyboard.press("Enter");
  await expect(check.getByRole("alert")).toHaveText("Enter the number with its area code.");
  expect((await check.boundingBox())!.height).toBe(tall);
  await shot("tender-6-check-wrong");
  await check.getByLabel("Phone number").fill("7135550142");
  await expect(check.getByRole("alert")).toHaveCount(0);
  await shot("tender-6-check-ask");
  await axe();
  await page.keyboard.press("Enter");
  await expect(check).toBeHidden();
  await expect(pay().getByRole("status", { name: "Check" })).toHaveText(money(total - 500));
  expect(await count()).toBe(1);
  await key("Clear").click();
  await key("3").click();
  await expect(key("No. 1042 (713) 555-0142")).toBeVisible();
  await shot("tender-6-check");
  await accept().click();
  expect(await balance()).toBe(total - 800);
  expect(await count()).toBe(1);

  // What was taken is not lost by a stray Return.
  await key("Return").click();
  const ask = page.getByRole("dialog", { name: "Leave this payment?" });
  await expect(ask).toContainText("Card $5.00, Check $3.00");
  await shot("tender-7-leave");
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(given()).toHaveCount(2);

  await type("Direct pay").click();
  const direct = page.getByRole("dialog", { name: "Direct pay" });
  await expect(direct.getByRole("button", { name: "Done" })).toBeDisabled();
  await direct.getByRole("button", { name: "Venmo" }).click();
  await direct.getByRole("button", { name: "Done" }).click();
  await expect(key("Venmo")).toBeVisible();
  // Tapped again, it asks again. The app leads on to its numbers.
  await type("Direct pay").click();
  await direct.getByRole("button", { name: "Zelle" }).click();
  await expect(direct.getByLabel("Reference number")).toBeFocused();
  await page.keyboard.type("ZL88412");
  await page.keyboard.press("Enter");
  await page.keyboard.type("0071");
  await shot("tender-8-direct-ask");
  await axe();
  await page.keyboard.press("Enter");
  await expect(direct).toBeHidden();
  await expect(key("Zelle Ref ZL88412 Receipt 0071")).toBeVisible();
  await shot("tender-8-direct");
  await axe();
  await key("Clear").click();
  await key("2").click();
  await accept().click();
  await key("$100").click();
  await shot("tender-9-mixed");
  await accept().click();
  await expect(page.getByRole("region", { name: "Change" })).toContainText(money(10000 - (total - 1000)));
  await shot("tender-10-mixed-change");
  expect(await lastSale()).toMatchObject({
    payment_status: "paid",
    payments: [
      "card_present:500",
      `cash:${total - 1000}:${10000 - total + 1000}`,
      "check:300:1042:+17135550142",
      "direct_pay:200:Zelle:ZL88412:0071",
    ],
  });
});

test("the order keeps what was written down about its payments", async () => {
  await page
    .getByRole("button", { name: /^Orders/ })
    .first()
    .click();
  // The table opens on what is unpaid; of the cashier's own, the newest is first.
  await page.getByRole("radio", { name: "Mine" }).check({ force: true });
  const sale = await sql("select display_number as number from public.orders order by placed_at desc limit 1");
  await page
    .getByRole("list", { name: "Orders" })
    .getByRole("button", { name: new RegExp(`^${sale.rows[0].number}\\b`) })
    .click();
  for (const text of ["No. 1042", "(713) 555-0142", "Zelle", "Ref ZL88412", "Receipt 0071"])
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  await shot("tender-10-order-details");
  await axe();
  await page.getByRole("button", { name: "Close orders" }).click();
});

test("a split gives each person their share and their own change", async () => {
  await scan(PLANTAIN);
  await scan(CHIN_CHIN);
  await openWindow();
  const total = await balance();
  await more("Split");
  await shot("tender-11-split-ask");
  await page.getByRole("dialog", { name: "Split between" }).getByRole("button", { name: "2" }).click();
  const first = Math.ceil(total / 2);
  await expect(pay().getByRole("status", { name: "Cash received" })).toHaveText(money(first));
  await shot("tender-11-split");
  await key("$100").click();
  await expect(pay()).toContainText(`Change due${money(10000 - first)}`);
  await accept().click();
  expect(await balance()).toBe(total - first);
  await type("Card").click();
  await accept().click();
  await expect(page.getByRole("region", { name: "Change" })).toBeVisible();
  expect(await lastSale()).toMatchObject({
    payment_status: "paid",
    payments: [`card_present:${total - first}`, `cash:${first}:0`],
  });
});

test("the shell goes on working: it leaves the payment, and asks first when money was taken", async () => {
  await scan(PLANTAIN);
  await openWindow();
  const drinks = page.getByRole("navigation", { name: "Menu categories" }).getByRole("button", { name: "Drinks" });
  await drinks.click();
  await expect(pay()).toBeHidden();
  await expect(page.getByRole("heading", { name: "Drinks" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the sale" }).click();

  await openWindow();
  await type("Card").click();
  await page.keyboard.type("1", { delay: 80 });
  await accept().click();
  const ask = page.getByRole("dialog", { name: "Leave this payment?" });
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await expect(ask).toContainText("Card $1.00");
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(given()).toHaveCount(1);
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await ask.getByRole("button", { name: "Leave" }).click();
  await expect(pay()).toBeHidden();
  await expect(page.getByRole("list", { name: "Orders" })).toBeVisible();
  await page.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await openWindow();
  await expect(given()).toHaveCount(0);
  await key("Return").click();
  await page.getByRole("button", { name: "Clear sale 1" }).click();
  await page.getByRole("dialog", { name: "Clear this sale?" }).getByRole("button", { name: "Clear sale" }).click();
});

test("customer, discount and hold from the window", async () => {
  await scan(PLANTAIN);
  await openWindow();
  await more("Customer");
  const customer = page.getByRole("dialog", { name: "Customer" });
  await customer.getByLabel("Find a customer").fill("Kwame");
  await customer.getByRole("button", { name: "Done" }).click();
  await expect(pay()).toContainText("Sale 1 · Kwame");
  await more("Discount");
  await page.getByRole("dialog", { name: "Extras" }).getByRole("button", { name: "Done" }).click();
  await key("$20").click();

  // The browser's own answer is what the till reads.
  const connected = (online: boolean) =>
    page.evaluate((now) => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => now });
      window.dispatchEvent(new Event(now ? "online" : "offline"));
    }, online);
  await connected(false);
  await expect(accept()).toBeDisabled();
  await expect(pay()).toContainText("No connection.");
  await shot("tender-offline");
  await connected(true);
  await expect(accept()).toBeEnabled();
  await more("Hold sale");
  await expect(pay()).toBeHidden();
  await expect(page.getByRole("button", { name: /^Sale 1/ })).toContainText("Kwame");
  await page.getByRole("button", { name: /^Sale 1/ }).click();
  await expect(tender()).toBeEnabled();
  await page.getByRole("button", { name: "Clear sale 1" }).click();
  await page.getByRole("dialog", { name: "Clear this sale?" }).getByRole("button", { name: "Clear sale" }).click();
});

test("a till that locks covers the window; unlocked, the money tapped is still there", async () => {
  await scan(PLANTAIN);
  await openWindow();
  await type("Card").click();
  await page.keyboard.type("1", { delay: 80 });
  await accept().click();
  await key("$20").click();
  const before = await count();
  // As after ten idle minutes: the server's clock decides.
  await sql(
    `update private.staff_sessions s set pos_active_at = now() - interval '11 minutes'
     from auth.sessions a, public.staff_members m
     where a.id = s.session_id and m.auth_user_id = a.user_id and m.username = 'unified' and s.app = 'pos'`,
  );
  await accept().click();
  const lock = page.getByRole("dialog", { name: "Ama Unified" });
  await expect(lock.getByRole("textbox", { name: "Password" })).toBeInViewport({ ratio: 1 });
  await shot("tender-locked");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(lock).toBeVisible();
  await lock.getByRole("textbox", { name: "Password" }).fill(DEV_PASSWORD);
  await lock.getByRole("button", { name: "Unlock" }).click();
  await expect(lock).toBeHidden();
  expect(await count()).toBe(before);
  await expect(given()).toHaveText([/Card.*\$1\.00/, /Cash.*\$20\.00/]);
  await accept().click();
  await expect(page.getByRole("region", { name: "Change" })).toBeVisible();
  expect(await count()).toBe(before + 1);
});

test("EBT SNAP is not on the till until it is switched on; then it pays for eligible groceries without their tax", async () => {
  await scan(PLANTAIN);
  await scan(CHIN_CHIN);
  await openWindow();
  await expect(pay().getByRole("region", { name: "Payment type" }).locator("button[aria-pressed]")).toHaveText([
    "Cash",
    "Card",
    "Check",
    "Direct pay",
  ]);
  await expect(pay()).not.toContainText("EBT");
  await shot("tender-12-ebt-off");
  await key("Return").click();

  const { rows: marked } = await sql(
    "select o.id, o.snap_eligible, v.id as variant from public.division_offerings o join public.product_variants v on v.product_id = o.product_id where v.id = $1",
    [id("c00a1")],
  );
  const { rows: outlet } = await sql("select ebt_snap_enabled from public.division_locations where id = $1", [
    id("a0c2"),
  ]);
  try {
    await sql("update public.division_offerings set snap_eligible = true where id = $1", [marked[0].id]);
    await sql("update public.division_locations set ebt_snap_enabled = true where id = $1", [id("a0c2")]);
    await page.reload();
    await expect(page.getByText("Scan the first item")).toBeVisible();
    // Nothing eligible yet: it is greyed, and a tap says why.
    await scan(PLANTAIN);
    await openWindow();
    await expect(type("EBT SNAP")).toHaveAttribute("aria-disabled", "true");
    await type("EBT SNAP").click({ force: true });
    await expect(pay()).toContainText("Nothing in this sale can be paid with EBT.");
    await expect(type("Cash")).toHaveAttribute("aria-pressed", "true");
    await key("Return").click();
    await scan(CHIN_CHIN);
    await openWindow();
    const total = await balance();
    await type("EBT SNAP").click();
    await expect(pay()).toContainText(/EBT can pay \$[\d.]+\./);
    await shot("tender-13-ebt");
    await axe();
    await accept().click();
    await expect(type("Cash")).toHaveAttribute("aria-pressed", "true");
    const left = await balance();
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(total);
    await key("Exact").click();
    await accept().click();
    await expect(page.getByRole("region", { name: "Change" })).toBeVisible();
    const sold = await lastSale();
    expect(sold.payment_status).toBe("paid");
    expect(sold.payments).toEqual([`cash:${left}:0`, `ebt_snap:${sold.total - left}`]);
  } finally {
    await sql("update public.division_offerings set snap_eligible = $2 where id = $1", [
      marked[0].id,
      marked[0].snap_eligible,
    ]);
    await sql("update public.division_locations set ebt_snap_enabled = $2 where id = $1", [
      id("a0c2"),
      outlet[0].ebt_snap_enabled,
    ]);
  }
});

test("the customer's screen follows the sale, shows the Zelle code with its amount, and says thank you", async () => {
  const seen = await context.newPage();
  await seen.setViewportSize({ width: 1366, height: 768 });
  const look = async (name: string) => {
    if (process.env.MAKOLA_SHOTS) await seen.screenshot({ path: `${process.env.MAKOLA_SHOTS}/${name}.png` });
  };
  const axeSeen = async () =>
    expect(
      (await new AxeBuilder({ page: seen }).setLegacyMode().withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze())
        .violations,
    ).toEqual([]);
  // Any picture stands for the shop's code: this one is squares, like a real one.
  await seen.setContent(
    `<svg width="290" height="290" viewBox="0 0 29 29">${Array.from({ length: 841 }, (_, n) =>
      (n * n + n * 7) % 5 < 2 ? `<rect x="${n % 29}" y="${Math.floor(n / 29)}" width="1" height="1"/>` : "",
    ).join("")}</svg>`,
  );
  const code = await seen.locator("svg").screenshot();
  const { rows: kept } = await sql("select * from public.location_pay_codes where app = 'Zelle'");
  const { rows: place } = await sql("select location_id from public.division_locations where id = $1", [id("a0c2")]);
  try {
    await sql("delete from public.location_pay_codes where app = 'Zelle'");
    await sql(
      `insert into public.location_pay_codes (location_id, app, image, updated_by_staff_id)
       select $1, 'Zelle', $2, id from public.staff_members where username = 'unified'`,
      [place[0].location_id, code],
    );
    await page.reload();
    await expect(page.getByText("Scan the first item")).toBeVisible();

    // The till opens it, in a window of its own.
    const opened = context.waitForEvent("page");
    await page.getByRole("button", { name: /^Unified|Till t/ }).click();
    await page.getByRole("menuitem", { name: "Customer screen" }).click();
    const popup = await opened;
    await expect(popup.getByRole("heading", { name: "Welcome" })).toBeVisible();
    await popup.close();
    await page.bringToFront();

    // It asks nobody to sign in, and one opened late shows the sale of now.
    await scan(PLANTAIN);
    await scan(CHIN_CHIN);
    await scan(CHIN_CHIN);
    await expect(tender()).toBeEnabled();
    await seen.goto(`${origin("pos")}/customer-screen`);
    const lines = seen.getByRole("list", { name: "Your items" }).getByRole("listitem");
    await expect(lines).toHaveCount(2);
    await expect(lines.first()).toContainText("× 2");
    const sum = seen.getByRole("complementary");
    const due = Number((await tender().textContent())!.replace(/[^\d]/g, ""));
    await expect(sum).toContainText(`Total${money(due)}`);
    await expect(seen.getByText(/unified/i)).toHaveCount(0);
    await look("customer-2-items");
    await axeSeen();
    const at = () => sum.locator("strong").boundingBox();
    const total = await at();

    // Part in cash, the rest with Zelle: the code comes as soon as the app is chosen.
    await openWindow();
    await key("$5").click();
    await accept().click();
    await expect(sum).toContainText("Cash$5.00");
    await type("Direct pay").click();
    const direct = page.getByRole("dialog", { name: "Direct pay" });
    await direct.getByRole("button", { name: "Venmo" }).click();
    await expect(seen.getByRole("heading", { name: "Pay with Zelle" })).toBeHidden();
    await direct.getByRole("button", { name: "Zelle" }).click();
    await expect(seen.getByRole("heading", { name: "Pay with Zelle" })).toBeVisible();
    await expect(seen.getByText("Amount to enter").locator("..")).toContainText(money(due - 500));
    const picture = seen.getByRole("img", { name: "Zelle code to scan" });
    expect(await picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(290);
    expect(await at()).toEqual(total);
    await look("customer-3-zelle");
    await axeSeen();
    await direct.getByRole("button", { name: "Done" }).click();
    await accept().click();
    await expect(seen.getByRole("heading", { name: "Thank you" })).toBeVisible();
    await expect(sum).toContainText(`Zelle${money(due - 500)}`);

    // The next customer is greeted; paid in cash, their change is what stands out.
    await page.getByRole("button", { name: "Next customer" }).click();
    await expect(seen.getByRole("heading", { name: "Welcome" })).toBeVisible();
    await look("customer-1-waiting");
    await axeSeen();
    await scan(PLANTAIN);
    await expect(lines).toHaveCount(1);
    await openWindow();
    const next = await balance();
    await key("$100").click();
    await accept().click();
    await expect(sum).toContainText(`Your change${money(10000 - next)}`);
    expect(await at()).toEqual(total);
    await look("customer-4-thanks");
    await axeSeen();

    // A wide monitor and a small one: nothing is cut off.
    await scan(PLANTAIN);
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1024, height: 768 },
    ]) {
      await seen.setViewportSize(size);
      const box = (await at())!;
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      await look(`customer-5-${size.width}`);
    }

    // Without a till there is nothing about anyone's sale on it.
    await page.goto("about:blank");
    await expect(seen.getByRole("heading", { name: "Welcome" })).toBeVisible();
  } finally {
    await sql("delete from public.location_pay_codes where app = 'Zelle'");
    for (const row of kept) {
      await sql("insert into public.location_pay_codes values ($1, $2, $3, $4, $5)", [
        row.location_id,
        row.app,
        row.image,
        row.updated_at,
        row.updated_by_staff_id,
      ]);
    }
    await seen.close();
  }
});
