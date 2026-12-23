import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * The Store's packing display (M5.5; ADR-083 §3, ADR-095). The Store manager (`smanager`,
 * two-step sign-in) adds a Store display in Admin → Devices and pairs it. A mixed order's
 * groceries appear only on the Store screen and its dish only on a Kitchen screen (made
 * here in the database, so no other manager's authenticator is touched). The packer starts
 * packing, ticks a line, the tick survives a reload, the Kitchen part's progress shows, and
 * Packed with a line not ticked asks first. Only this run's devices are removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const stamp = Date.now().toString(36);
const bench = `Packing ${stamp}`;
const pass = `Pass ${stamp}`;
const customer = `Packing ${stamp}`;
/** One address per run: the stock its order takes is given back at the end; db:clean-test removes the order. */
const email = `packing-${stamp}@example.test`;
let manager: Page;
let store: { context: BrowserContext; page: Page };
let kitchen: { context: BrowserContext; page: Page };
let order: { id: string; number: string; storeGroup: string; kitchenGroup: string };

async function forgetAuthenticator() {
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'smanager')",
  );
}

/** Gives back the stock this run's order took (the groceries are tracked), as till-helpers does for the till. */
const returnStock = (address: string) =>
  sql(`
    set local session_replication_role = replica;
    with sold as (
      delete from public.inventory_movements m
      using public.order_items i, public.fulfillment_groups g, public.orders o
      where m.order_item_id = i.id and i.fulfillment_group_id = g.id and g.order_id = o.id
        and o.contact_email = '${address}'
      returning m.inventory_location_id, m.variant_id, m.quantity),
    net as (select inventory_location_id, variant_id, sum(quantity) as quantity from sold group by 1, 2)
    update public.inventory_levels l set on_hand = l.on_hand - n.quantity
    from net n where l.inventory_location_id = n.inventory_location_id and l.variant_id = n.variant_id;
  `);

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

/** "Order 12, Packing M.": the ticket's accessible name. */
const ticket = (page: Page) =>
  page.getByRole("article", { name: `Order ${order.number}, Packing ${stamp[0]!.toUpperCase()}.` });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await forgetAuthenticator();
  manager = await browser.newPage();
  await signInStaff(manager, "admin", "smanager", "/devices");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/devices`);
});

test.afterAll(async () => {
  await store?.context.close();
  await kitchen?.context.close();
  await manager?.close();
  await sql(
    `delete from public.kds_item_picks where device_id in (select id from public.devices where name = any($1))`,
    [[bench, pass]],
  );
  await sql(
    `update public.devices set status = 'revoked', revoked_at = now(), revoke_reason = 'e2e run ended'
     where name = any($1) and status <> 'revoked'`,
    [[bench, pass]],
  );
  await returnStock(email);
  await forgetAuthenticator();
});

test("a Store manager adds a Store display, and it pairs as a packing screen", async ({ browser }) => {
  await expect(manager.getByRole("heading", { name: "Devices", exact: true })).toBeVisible();
  // Only the Store's displays: no tills, no type filter, no Kitchen settings.
  await expect(manager.getByRole("radiogroup", { name: "Type of device" })).toHaveCount(0);
  await expect(manager.getByRole("button", { name: "Kitchen settings" })).toHaveCount(0);
  await expect(manager.getByRole("button", { name: "Store display settings" })).toBeVisible();

  await manager.getByRole("button", { name: "Add display" }).click();
  const add = manager.getByRole("complementary", { name: "Add a Store display" });
  await add.getByLabel("Display name").fill(bench);
  await add.getByRole("button", { name: "Add display and get code" }).click();
  const dialog = manager.getByRole("dialog", { name: "Pairing code" });
  const code = (await dialog.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/).textContent())!.trim();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(
    manager.getByRole("region", { name: "Devices" }).getByRole("listitem").filter({ hasText: bench }),
  ).toContainText("Store display · Interactive · Board");

  store = await pairScreen(browser, code);
  await expect(store.page.getByRole("heading", { name: `Makola Store · ${bench}` })).toBeVisible();
  await expect(store.page.getByRole("region", { name: "New orders" })).toBeVisible();
  await expect(store.page.getByRole("region", { name: "Packing orders" })).toBeVisible();
  await expect(store.page.getByRole("region", { name: "Packed orders" })).toBeVisible();
});

test("a mixed order: groceries only on the Store screen, the dish only on the Kitchen screen", async ({ browser }) => {
  test.setTimeout(90_000);
  // A Kitchen screen for the same location, made in the database (no Kitchen manager signs in).
  const { rows: made } = await sql(
    `with d as (
       insert into public.devices (kind, location_id, division_location_id, name, capabilities)
       values ('kds_display', $1, $2, $3, '{kds.view,kds.transition}') returning id)
     , s as (insert into public.kds_screens (division_location_id, name, device_id) select $2, $3, id from d)
     select private.issue_pairing_code(id) ->> 'pairing_code' as code from d`,
    [id("1"), id("a0c1"), pass],
  );
  kitchen = await pairScreen(browser, made[0].code);

  // One dish, and two grocery lines in two of the shop's categories (Drinks, then Snacks).
  const { rows } = await sql(
    `select api.place_order(jsonb_build_object(
       'channel', 'online', 'origin_app', 'landing', 'location_id', $1::uuid, 'idempotency_key', gen_random_uuid(),
       'customer', jsonb_build_object('name', $2::text, 'email', $11::text, 'phone', '+17135550199'),
       'groups', jsonb_build_array(
         jsonb_build_object('division_id', $3::uuid, 'method', 'pickup',
                            'scheduled_for', api.pickup_times('kitchen', 3) -> 'slots' ->> 0),
         jsonb_build_object('division_id', $4::uuid, 'method', 'pickup',
                            'scheduled_for', api.pickup_times('store', 3) -> 'slots' ->> 0)),
       'lines', jsonb_build_array(
         jsonb_build_object('division_id', $3::uuid, 'offering_id', $5::uuid, 'variant_id', $6::uuid, 'quantity', 1),
         jsonb_build_object('division_id', $4::uuid, 'offering_id', $7::uuid, 'variant_id', $8::uuid, 'quantity', 1),
         jsonb_build_object('division_id', $4::uuid, 'offering_id', $9::uuid, 'variant_id', $10::uuid, 'quantity', 2)))
     ) ->> 'order_id' as id`,
    [
      id("1"),
      customer,
      id("d1"),
      id("d2"),
      id("d0016"),
      id("c0151"),
      id("d000b"),
      id("c00a1"),
      id("d0003"),
      id("c0021"),
      email,
    ],
  );
  // Released to both screens now, whatever the hour (as kds.spec does).
  const { rows: groups } = await sql(
    `update public.fulfillment_groups g
     set status = 'pending', hold_reason = null, released_at = now(), version = g.version + 1
     from public.orders o join public.divisions d on true
     where o.id = g.order_id and o.id = $1 and d.id = g.division_id
     returning g.id, d.code, o.display_number`,
    [rows[0].id],
  );
  for (const g of groups) await sql("select private.signal_group($1)", [g.id]);
  order = {
    id: rows[0].id,
    number: groups[0].display_number,
    storeGroup: groups.find((g) => g.code === "store")!.id,
    kitchenGroup: groups.find((g) => g.code === "kitchen")!.id,
  };

  // The groceries arrive on the Store screen within seconds, the dish never does; and the reverse.
  const packing = ticket(store.page);
  await expect(packing).toBeVisible({ timeout: 10_000 });
  await expect(packing.getByRole("checkbox")).toHaveCount(2);
  await expect(packing).not.toContainText("Sobolo");
  await expect(packing).toContainText("Kitchen part: Not started");
  const dish = ticket(kitchen.page);
  await expect(dish).toBeVisible({ timeout: 10_000 });
  await expect(dish).not.toContainText("Chin Chin");
  await expect(dish).not.toContainText("Bottled Water");
  await expect(dish).toContainText("Also in this order: Makola Store (2), handled separately");

  // The pick list follows the shop's categories: Drinks before Snacks.
  await expect(packing.getByText(/^(Drinks|Snacks)$/)).toHaveText(["Drinks", "Snacks"]);
  // Nothing is ticked before packing starts.
  await expect(packing.getByRole("checkbox").first()).toBeDisabled();

  await packing.getByRole("button", { name: "Start packing" }).click();
  await expect(
    store.page.getByRole("region", { name: "Packing orders" }).getByRole("article", {
      name: `Order ${order.number}, Packing ${stamp[0]!.toUpperCase()}.`,
    }),
  ).toBeVisible();
  const water = packing.getByRole("checkbox", { name: /Bottled Water/ });
  await water.check();
  await expect(packing).toContainText("1 of 2 picked");

  // The tick is saved: a reload shows it.
  await store.page.reload();
  await store.page.getByRole("button", { name: "Tap to start" }).click();
  await expect(ticket(store.page).getByRole("checkbox", { name: /Bottled Water/ })).toBeChecked();

  // The Kitchen starts the dish: the Store ticket shows it within seconds.
  await dish.getByRole("button", { name: "Accept" }).click();
  await expect(ticket(store.page)).toContainText(/Kitchen part: Accepted/, { timeout: 10_000 });

  // Packed with a line not ticked asks first.
  const { rows: before } = await sql("select total_cents from public.orders where id = $1", [order.id]);
  await ticket(store.page).getByRole("button", { name: "Packed" }).click();
  await expect(ticket(store.page)).toContainText("1 line not ticked.");
  await ticket(store.page).getByRole("button", { name: "Packed anyway" }).click();
  await expect(
    store.page.getByRole("region", { name: "Packed orders" }).getByRole("article", {
      name: `Order ${order.number}, Packing ${stamp[0]!.toUpperCase()}.`,
    }),
  ).toBeVisible();

  // Ticks never change the order, and the customer is not told "ready" while the food is cooking.
  const { rows: after } = await sql(
    `select o.total_cents, g.status,
            (select count(*)::int from public.notification_outbox n where n.order_id = o.id and n.kind = 'order_ready') as ready_emails
     from public.orders o join public.fulfillment_groups g on g.order_id = o.id and g.id = $2
     where o.id = $1`,
    [order.id, order.storeGroup],
  );
  expect(after[0]).toEqual({ total_cents: before[0].total_cents, status: "ready", ready_emails: 0 });
});
