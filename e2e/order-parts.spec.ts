import { expect, test } from "@playwright/test";
import { resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { cancelOpenOrders } from "./order-helpers";

/**
 * One order, two parts (roadmap M5.4; ADR-083, ADR-090). A guest orders dishes and three
 * packs of groceries; Store staff (`sstaff`) find one pack missing and take it out of the
 * order in Admin. The line says so, the Store total drops by the pack's own price, the
 * customer's "your order has changed" email is queued, and Kitchen staff never see it.
 */

test.describe.configure({ mode: "serial" });

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const stamp = Date.now().toString(36);
const customer = `Parts ${stamp}`;
const email = `parts-${stamp}@example.test`;
const admin = (path: string) => `${origin("admin")}${path}`;
let storeGroup = "";
let orderId = "";

test.beforeAll(async () => {
  await resetThrottling();
  // Scheduled for the first slot both parts offer, so the test works at any hour.
  const { rows } = await sql(
    `with slot as (
       select min((k #>> '{}')::timestamptz) as at from jsonb_array_elements(api.pickup_times('kitchen', 3) -> 'slots') k
       where (k #>> '{}') in (select s #>> '{}' from jsonb_array_elements(api.pickup_times('store', 3) -> 'slots') s)),
     line as (
       select o.division_id, o.id as offering_id, v.id as variant_id, p.slug
       from public.division_offerings o join public.products p on p.id = o.product_id
       join public.product_variants v on v.product_id = p.id and v.archived_at is null
       where (o.division_id, p.slug) in (($1::uuid, 'bottled-water'), ($2::uuid, 'chin-chin')))
     select api.place_order(jsonb_build_object(
       'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
       'customer', jsonb_build_object('name', $3::text, 'email', $4::text),
       'groups', jsonb_build_array(
         jsonb_build_object('division_id', $1::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot)),
         jsonb_build_object('division_id', $2::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot))),
       'lines', (select jsonb_agg(jsonb_build_object(
                   'division_id', l.division_id, 'offering_id', l.offering_id, 'variant_id', l.variant_id,
                   'quantity', case l.slug when 'chin-chin' then 3 else 1 end)) from line l))) ->> 'order_id' as id`,
    [id("d1"), id("d2"), customer, email],
  );
  orderId = rows[0].id;
  const groups = await sql(`select id from public.fulfillment_groups where order_id = $1 and division_id = $2`, [
    orderId,
    id("d2"),
  ]);
  storeGroup = groups.rows[0].id;
});

// The run's open order is cancelled the staff's way: stock comes back, the Dashboard's figures do not climb.
test.afterAll(async () => {
  await cancelOpenOrders("o.contact_email = $1", [email]);
});

test("Store staff take a missing pack out of a mixed order", async ({ page }) => {
  await signInStaff(page, "admin", "sstaff", `/orders/${storeGroup}`);
  await expect(page).toHaveURL(admin(`/orders/${storeGroup}`), { timeout: 20_000 });
  const items = page.getByRole("region", { name: "Items" });
  await expect(items).toContainText("The customer collects everything together.");
  const before = await sql(`select total_cents::int as total from public.fulfillment_groups where id = $1`, [
    storeGroup,
  ]);

  await items.getByRole("button", { name: "Take out" }).click();
  const dialog = page.getByRole("dialog", { name: /^Take out/ });
  await expect(dialog.getByLabel("How many")).toHaveValue("1");
  await expect(dialog.getByLabel("Reason")).toHaveValue("Out of stock");
  await dialog.getByRole("button", { name: "Take out" }).click();
  await expect(dialog).toBeHidden();

  await expect(items).toContainText("1 taken out · Out of stock");
  await expect(items.getByText("Taken out", { exact: true })).toBeVisible();
  const { rows } = await sql(
    `select r.total_cents::int as removed, i.line_total_cents::int as line,
            (select count(*)::int from public.notification_outbox n
             where n.order_id = r.order_id and n.kind = 'order_adjusted' and n.status = 'queued') as emails
     from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
     where r.fulfillment_group_id = $1`,
    [storeGroup],
  );
  expect(rows).toHaveLength(1);
  // A third of the line, its tax included, to the cent (pgTAP 39 checks the rounding).
  expect(Math.abs(rows[0].removed * 3 - rows[0].line)).toBeLessThanOrEqual(3);
  expect(rows[0].emails).toBe(1);
  await expect(items).toContainText(
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
      (before.rows[0].total - rows[0].removed) / 100,
    ),
  );
  // The history says who took it out.
  await expect(page.getByRole("region", { name: "History" })).toContainText("Item taken out");
});

test("the Kitchen part is not the Store's to change", async ({ page }) => {
  const kitchenGroup = (
    await sql(`select id from public.fulfillment_groups where order_id = $1 and division_id = $2`, [orderId, id("d1")])
  ).rows[0].id;
  await signInStaff(page, "admin", "sstaff", "/orders");
  await expect(page).toHaveURL(admin("/orders"), { timeout: 20_000 });
  expect((await page.goto(admin(`/orders/${kitchenGroup}`)))?.status()).toBe(404);
});
