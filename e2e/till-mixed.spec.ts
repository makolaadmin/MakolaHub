import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";
import { cancelOpenOrders } from "./order-helpers";

/**
 * Till check (M5.6): one mixed order taken at the till reaches both displays and is paid
 * once. A walk-in's groceries are handed over at the counter (ADR-096), so the order that
 * reaches both screens is a phone order with both parts (ADR-094): its dish goes to the
 * Kitchen display, its groceries to the Store's packing display (ADR-095), each with only
 * its own items, and one cash payment at the till pays the whole order. The devices are
 * made in the database; only this run's are revoked, and its stock is given back.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
let till: Page;
let kitchen: { context: BrowserContext; page: Page };
let store: { context: BrowserContext; page: Page };
let restoreHours: () => Promise<void>;
const phone = `713555${String(Date.now()).slice(-4)}`;
// Order numbers start again each day, and a display keeps an unfinished order from the day before:
// the caller's name is this run's own, so an older order with the same number is never taken for it.
const caller = `Mixed${[...phone.slice(-4)].map((d) => "abcdefghij"[Number(d)]).join("")}`;

async function storeDisplayCode(name: string): Promise<string> {
  const { rows } = await sql(
    `with d as (
       insert into public.devices (kind, location_id, division_location_id, name, capabilities)
       values ('kds_display', $1, $2, $3, '{kds.view,kds.transition}') returning id),
     s as (insert into public.kds_screens (division_location_id, name, device_id) select $2, $3, id from d)
     select private.issue_pairing_code(id) ->> 'pairing_code' as code from d`,
    [id("1"), id("a0c2"), name],
  );
  return rows[0].code;
}

async function pairScreen(browser: Browser, code: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin("admin")}/kds/pair`);
  await page.getByLabel("Pairing code").fill(code);
  await page.getByRole("button", { name: "Pair screen" }).click();
  await expect(page).toHaveURL(`${origin("admin")}/kds`);
  await page.getByRole("button", { name: "Tap to start" }).click();
  return { context, page };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  restoreHours = await openAllDay([id("a0c1"), id("a0c2")]);
  kitchen = await pairScreen(browser, await deviceCode("kds_display", `Mixed pass ${stamp}`));
  store = await pairScreen(browser, await storeDisplayCode(`Mixed bench ${stamp}`));

  till = await (await browser.newContext()).newPage();
  await signInStaff(till, "pos", "unified");
  await expect(till).not.toHaveURL(/\/sign-in/);
  await till.goto(`${origin("pos")}/`);
  await till.getByRole("button", { name: "Enter till code" }).click();
  await till.getByLabel("Pairing code").fill(await deviceCode("pos_terminal", `Till ${stamp}`));
  await till.getByRole("button", { name: "Pair till" }).click();
  await expect(till.getByRole("heading", { name: "All items" })).toBeVisible();
});

test.afterAll(async () => {
  // So that `pnpm db:clean-test` knows this suite's customer and order.
  await sql("update public.customers set email = 'till-mixed@example.test' where phone_e164 = $1 and email is null", [
    `+1${phone}`,
  ]);
  await restoreHours?.();
  // The run's open orders are cancelled the staff's way, so the Dashboard's figures do not climb.
  await cancelOpenOrders("d.name = $1", [`Till ${stamp}`]);
  await returnStock(stamp);
  await till?.context().close();
  await kitchen?.context.close();
  await store?.context.close();
  await revokeDevices(stamp);
});

test("a mixed phone order reaches the Kitchen and Store displays with its own items, and is paid once", async () => {
  test.setTimeout(90_000);
  const row = till.getByRole("region", { name: "Order details" });
  const cart = till.getByRole("region", { name: /Order Cart/ });
  const search = till.getByLabel("Scan or search an item");

  // A caller wants a drink from the Kitchen and a grocery from the Store, collected together.
  await row.getByLabel("Customer name").fill(`${caller} Caller`);
  await row.getByRole("combobox", { name: "Phone" }).fill(phone);
  await search.fill("bottled w");
  await search.press("Enter");
  await expect(cart.getByText("Kitchen", { exact: true })).toBeVisible();
  await row.getByRole("radio", { name: "Call-in" }).click();
  await till.getByRole("button", { name: /Goya Sweet Plantain/ }).click();
  await expect(cart.getByText("Store", { exact: true })).toBeVisible();
  await expect(cart).not.toContainText("Handed over now");
  await till.getByRole("button", { name: /^Submit/ }).click();
  await expect(till.getByRole("heading", { name: /^Order sent/ })).toBeVisible();

  const { rows } = await sql(
    `select o.id, o.display_number as number, o.total_cents,
            array_agg(d.code || ':' || g.method order by d.code) as parts
     from public.orders o join public.customers c on c.id = o.customer_id
     join public.fulfillment_groups g on g.order_id = o.id join public.divisions d on d.id = g.division_id
     where c.phone_e164 = $1 group by o.id order by o.placed_at desc limit 1`,
    [`+1${phone}`],
  );
  const order = rows[0];
  expect(order.parts).toEqual(["kitchen:pickup", "store:pickup"]);
  const name = `Order ${order.number}, ${caller} C.`;

  // The Kitchen screen: the drink only, and a note that the Store has the rest.
  const dish = kitchen.page.getByRole("article", { name });
  await expect(dish).toContainText("WATER", { timeout: 5_000 });
  await expect(dish).toContainText("Store part: 1 item");
  await expect(dish).not.toContainText("Plantain");
  // Cards say nothing about the money (the packers do not take it).
  await expect(dish).not.toContainText("Unpaid");

  // The Store screen: the grocery only, ticked off as it is packed, and how far the Kitchen part is.
  const packing = store.page.getByRole("article", { name });
  await expect(packing).toContainText("Goya Sweet Plantain", { timeout: 5_000 });
  await expect(packing).not.toContainText(/water/i);
  await expect(packing).toContainText(/Kitchen part: /);
  await expect(packing).not.toContainText("Unpaid");
  await packing.getByRole("button", { name: "Start packing" }).click();
  await packing.getByRole("checkbox", { name: /Goya Sweet Plantain/ }).check();
  await packing.getByRole("button", { name: "Packed" }).click();
  await expect(store.page.getByRole("region", { name: "Packed orders" }).getByRole("article", { name })).toBeVisible();

  // One payment at the till pays the whole order: both parts.
  await till.getByRole("button", { name: /^Take payment/ }).click();
  const dialog = till.getByRole("region", { name: "Take payment" });
  await dialog.getByRole("button", { name: "$50", exact: true }).click();
  await expect(dialog).toContainText(/Change due\$\d+\.\d\d/);
  await dialog.getByRole("button", { name: /^Accept/ }).click();
  await expect(dialog).toBeHidden();

  const { rows: paid } = await sql(
    `select o.payment_status::text as status, private.order_due_cents(o.id)::int as due,
            (select count(*)::int from public.payments p where p.order_id = o.id and p.status = 'succeeded') as payments,
            (select sum(p.amount_cents)::int from public.payments p where p.order_id = o.id and p.status = 'succeeded') as amount
     from public.orders o where o.id = $1`,
    [order.id],
  );
  expect(paid[0]).toEqual({ status: "paid", due: 0, payments: 1, amount: Number(order.total_cents) });

  // The order is no longer waiting for money at the till.
  await till.getByRole("button", { name: /^Orders(,|$)/ }).click();
  await till.getByRole("radio", { name: "Unpaid" }).click();
  await expect(till.getByRole("list", { name: "Orders" })).not.toContainText(order.number);
});
