import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { cancelOpenOrders } from "./order-helpers";

/**
 * Kitchen orders in Makola Admin (M2.5: FR-S-01…03, FR-S-07). A guest places a
 * mixed Kitchen + Store order (scheduled, so the test works at any hour); Kitchen
 * staff (`kshift`, which no other spec signs in as) see only the Kitchen part,
 * take it from Scheduled to Picked up with a cash payment, and a stale action
 * shows "Already updated".
 */

test.describe.configure({ mode: "serial" });

/** Clicks Export and reads the file it gives: its name and its lines. */
async function exported(on: Page) {
  const download = on.waitForEvent("download");
  await on.getByRole("button", { name: "Export as CSV" }).click();
  const file = await download;
  const text = await readFile((await file.path())!, "utf8");
  return {
    name: file.suggestedFilename(),
    lines: text
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n"),
  };
}

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const customer = `Mixed ${Date.now().toString(36)}`;
// Each run its own contact: online orders are limited per phone and email each hour.
const email = `mixed-${Date.now().toString(36)}@example.test`;
const digits = String(Date.now()).slice(-4);
const phone = `+1832556${digits}`;
let page: Page;
let autoAccept = false;
let groupId = "";
let kitchenOnlyId = "";

/** A guest order, as the Kitchen site places it (api.place_order with no signed-in user). */
async function guestOrder(name: string, withStore: boolean): Promise<string> {
  await sql(
    `select api.place_order(jsonb_build_object(
       'channel', 'online', 'origin_app', 'kitchen', 'location_id', $1::uuid,
       'customer', jsonb_build_object('name', $2::text, 'email', '${email}', 'phone', '${phone}'),
       'idempotency_key', gen_random_uuid(),
       'groups', jsonb_build_array(
         jsonb_build_object('division_id', $3::uuid, 'method', 'pickup',
                            'scheduled_for', api.pickup_times('kitchen', 3) -> 'slots' ->> 0))
         || case when $9 then jsonb_build_array(jsonb_build_object('division_id', $4::uuid, 'method', 'pickup',
                            'scheduled_for', api.pickup_times('store', 3) -> 'slots' ->> 0)) else '[]'::jsonb end,
       'lines', jsonb_build_array(
         jsonb_build_object('division_id', $3::uuid, 'offering_id', $5::uuid, 'variant_id', $6::uuid, 'quantity', 2))
         || case when $9 then jsonb_build_array(jsonb_build_object('division_id', $4::uuid, 'offering_id', $7::uuid,
                            'variant_id', $8::uuid, 'quantity', 1)) else '[]'::jsonb end))`,
    [id("1"), name, id("d1"), id("d2"), id("d0016"), id("c0151"), id("d0009"), id("c0081"), withStore],
  );
  const { rows } = await sql(
    `select g.id from public.fulfillment_groups g join public.orders o on o.id = g.order_id
     where o.contact_name = $1 and g.division_id = $2`,
    [name, id("d1")],
  );
  return rows[0].id;
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  // Staff accept the order here (the seed's setting, which Admin can change).
  autoAccept = (await sql("select auto_accept_online as on from public.division_locations where id = $1", [id("a0c1")]))
    .rows[0].on;
  await sql("update public.division_locations set auto_accept_online = false where id = $1", [id("a0c1")]);
  // Earlier runs' test orders (@example.test) are cancelled the customer's way
  // (stock goes back), so the Scheduled tab's 100-row page cannot fill up and
  // hide this run's order.
  await sql(
    `select private.customer_cancel(o.id) from public.orders o
     where o.contact_email like '%@example.test' and private.customer_can_cancel(o.id)`,
  );
  groupId = await guestOrder(customer, true);
  kitchenOnlyId = await guestOrder(`Solo ${Date.now().toString(36)}`, false);
  page = await browser.newPage();
  await signInStaff(page, "admin", "kshift", "/orders");
  await expect(page).toHaveURL(`${origin("admin")}/orders`);
});

test.afterAll(async () => {
  await page?.close();
  await sql("update public.division_locations set auto_accept_online = $2 where id = $1", [id("a0c1"), autoAccept]);
  await cancelOpenOrders("o.contact_email = $1", [email]);
});

test("the list shows the Kitchen part of a mixed order, without the Store items", async () => {
  await expect(page.getByRole("heading", { level: 1, name: "Orders" })).toBeVisible();
  const status = page.getByRole("combobox", { name: "Status" });
  const row = page.getByRole("row").filter({ hasText: customer });
  // Under parallel load a choice can land before hydration: retry until it takes. Each
  // try picks another status first, since choosing the value already shown sends no change.
  await expect(async () => {
    await status.selectOption("all");
    await status.selectOption("scheduled");
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(row).toContainText("2× Chilled Sobolo");
  await expect(row).toContainText("Mixed");
  await expect(row).not.toContainText("Tom Brown");
  // Export is in the bar the ticks open, and gives the ticked orders.
  await expect(page.getByRole("button", { name: "Export as CSV" })).toHaveCount(0);
  await row.getByRole("checkbox").check();
  const { name, lines } = await exported(page);
  expect(name).toMatch(/^orders-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(lines[0]).toBe("Order,Reference,Placed,Division,Channel,Method,Status,Customer,Items,Total,Paid");
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(",Scheduled,");
  expect(lines[1]).toContain(customer);
  expect(lines[1]).toContain("2× Chilled Sobolo");
  await row.getByRole("link").click();
  await expect(page).toHaveURL(`${origin("admin")}/orders/${groupId}`);
});

test("the order page shows only the Kitchen items and counts the others", async () => {
  await expect(page.getByText("Also in this order: 1 item from another division")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Tom Brown");
  await expect(page.getByText(customer)).toBeVisible();
  await expect(page.getByRole("link", { name: `(832) 556-${digits}` })).toBeVisible();
  // The POS takes payment for an order with Store items; Kitchen staff see it as unpaid.
  await expect(page.getByText(/^Unpaid · this order includes items from another division/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Take payment" })).toHaveCount(0);
});

test("a stale action shows Already updated", async () => {
  await page.goto(`${origin("admin")}/orders/${kitchenOnlyId}`);
  await expect(page.getByRole("button", { name: "Start now" })).toBeVisible();
  // Someone else changed the group; no signal is sent, so this page still has the old version.
  await sql("update public.fulfillment_groups set version = version + 1 where id = $1", [kitchenOnlyId]);
  await page.getByRole("button", { name: "Start now" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Already updated" })).toBeVisible();
});

test("Change opens a small calendar for the pickup, and the phone is edited in place", async () => {
  await page.goto(`${origin("admin")}/orders/${kitchenOnlyId}`);
  const calendar = page.getByRole("dialog", { name: "Change pickup" });
  // Retried until hydrated; Change toggles, so only click while the calendar is closed.
  await expect(async () => {
    if (!(await calendar.isVisible())) await page.getByRole("button", { name: "Change" }).click();
    await expect(calendar).toBeVisible({ timeout: 1_000 });
  }).toPass();
  // The last day shown, so the order stays scheduled for the next test.
  const days = calendar.getByRole("group", { name: "Day" }).getByRole("button", { disabled: false });
  await days.last().click();
  await calendar.getByRole("group", { name: "Time" }).getByRole("button").first().click();
  await calendar.getByRole("button", { name: "Set pickup" }).click();
  await expect(calendar).toBeHidden();
  await expect(page.getByRole("region", { name: "History" })).toContainText("Pickup time changed");

  await page.getByRole("button", { name: "Edit phone" }).click();
  await page.getByLabel("Contact phone").fill("(713) 555-0144");
  await page.getByLabel("Contact phone").press("Enter");
  await expect(page.getByRole("link", { name: "(713) 555-0144" })).toBeVisible();
});

test("staff take the order from Scheduled to Picked up with a cash payment", async () => {
  const step = async (name: string, status: string) => {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByText(status, { exact: true }).first()).toBeVisible();
  };
  await step("Start now", "New");
  await step("Accept", "Accepted");
  await step("Start preparing", "Preparing");
  await step("Mark ready", "Ready");
  await expect(page.getByText(/^Collect by .+ cancelled as not collected\.$/)).toBeVisible();

  await page.getByRole("button", { name: "Take payment" }).click();
  const dialog = page.getByRole("dialog", { name: /^Take payment/ });
  await dialog.getByLabel("Cash received").fill("20");
  await expect(dialog).toContainText("Change:");
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();

  await step("Picked up", "Picked up");
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("Accepted");
  await expect(history).toContainText("Payment recorded");
  await expect(history).toContainText("Esi Shift");
});

test("Store staff cannot open the Kitchen order", async ({ browser }) => {
  const other = await browser.newPage();
  await signInStaff(other, "admin", "sstaff");
  await expect(other).not.toHaveURL(/\/sign-in/);
  const response = await other.goto(`${origin("admin")}/orders/${groupId}`);
  // Their own orders open on the same page (ADR-093); this one is not found.
  expect(response?.status()).toBe(404);
  await expect(other.getByText("Chilled Sobolo")).toHaveCount(0);
  await other.close();
});
