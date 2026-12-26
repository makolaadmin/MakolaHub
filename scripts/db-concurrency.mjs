#!/usr/bin/env node
// Concurrency check for order placement (roadmap M1.5), run against the local stack:
//   1. 20 parallel submissions of the same request (same idempotency key) → 1 order.
//   2. 20 parallel different requests → 20 orders with 20 distinct daily numbers.
//   3. 8 parallel buyers for the last tracked unit → 1 order, 7 refused, stock 0.
// Guests order through api.place_guest_order as service_role, the way the app's
// server does after its Turnstile check (0137, ADR-130); anon may not order.
// It creates its own location, open around the clock, and removes everything it
// made when it finishes. Usage: pnpm db:concurrency  (DATABASE_URL overrides the
// local database URL).
import { randomUUID } from "node:crypto";
import pg from "pg";

const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const PARALLEL = 20;
const KITCHEN = "00000000-0000-4000-8000-0000000000d1";
const WATER_OFFERING = "00000000-0000-4000-8000-0000000d0002";
const WATER_VARIANT = "00000000-0000-4000-8000-0000000c0021";
const STORE = "00000000-0000-4000-8000-0000000000d2";
const STORE_WATER_OFFERING = "00000000-0000-4000-8000-0000000d0003"; // tracked stock
const BUYERS = 8;

const locationId = randomUUID();
const outletId = randomUUID();
const storeOutletId = randomUUID();
const shelfId = randomUUID();
const prefix = "Z" + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + "Q";

function storeOrder(key) {
  return {
    channel: "online",
    origin_app: "store",
    location_id: locationId,
    customer: { name: "Concurrency Test", email: `concurrency-${key.slice(0, 8)}@test.invalid` },
    idempotency_key: key,
    groups: [{ division_id: STORE, method: "pickup" }],
    lines: [{ division_id: STORE, offering_id: STORE_WATER_OFFERING, variant_id: WATER_VARIANT, quantity: 1 }],
  };
}

function order(key) {
  return {
    channel: "online",
    origin_app: "kitchen",
    location_id: locationId,
    // One email per submission: orders are limited per contact (0051), and this test is about numbering.
    customer: { name: "Concurrency Test", email: `concurrency-${key.slice(0, 8)}@test.invalid` },
    idempotency_key: key,
    groups: [{ division_id: KITCHEN, method: "pickup" }],
    lines: [{ division_id: KITCHEN, offering_id: WATER_OFFERING, variant_id: WATER_VARIANT, quantity: 1 }],
  };
}

async function setup(db) {
  await db.query("begin");
  try {
    await fixture(db);
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
  await db.query("commit");
}

async function fixture(db) {
  await db.query(
    `insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix,
                                   require_registered_pos_terminal)
     values ($1, $2, 'Concurrency test', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', $3, false)`,
    [locationId, `concurrency-${locationId.slice(0, 8)}`, prefix],
  );
  await db.query(
    `insert into public.division_locations (id, division_id, location_id, online_ordering_enabled)
     values ($1, $2, $3, true)`,
    [outletId, KITCHEN, locationId],
  );
  await db.query(
    `insert into public.division_locations (id, division_id, location_id, online_ordering_enabled)
     values ($1, $2, $3, true)`,
    [storeOutletId, STORE, locationId],
  );
  await db.query(
    `insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
     select o, d, '00:00', '24:00' from unnest($1::uuid[]) o, generate_series(0, 6) d`,
    [[outletId, storeOutletId]],
  );
  // The Store's shelf holds exactly one bottle of the tracked water.
  await db.query(
    `insert into public.inventory_locations (id, division_location_id, location_id, code, name, is_default)
     values ($1, $2, $3, $4, 'Concurrency shelf', true)`,
    [shelfId, storeOutletId, locationId, "cc_shelf"],
  );
  await db.query(
    `update public.offering_locations set is_listed = true, inventory_location_id = $3
     where offering_id = $1 and division_location_id = $2`,
    [STORE_WATER_OFFERING, storeOutletId, shelfId],
  );
  await db.query(`select private.apply_movement($1, $2, 1, 'adjustment')`, [shelfId, WATER_VARIANT]);
  await db.query(
    `update public.offering_locations set is_listed = true where offering_id = $1 and division_location_id = $2`,
    [WATER_OFFERING, outletId],
  );
  await db.query(
    `insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective)
     select $1, id, 825, tstzrange(now() - interval '1 day', null) from public.tax_categories`,
    [locationId],
  );
}

// Removes the fixture and every order placed at it. Orders and their history are
// append-only, so this runs with triggers off (replica mode) on the test database only.
async function cleanup(db) {
  await db.query("begin");
  await db.query("set local session_replication_role = replica");
  const orders = "(select id from public.orders where location_id = $1)";
  const groups = `(select id from public.fulfillment_groups where order_id in ${orders})`;
  const items = `(select id from public.order_items where fulfillment_group_id in ${groups})`;
  await db.query(`delete from public.order_item_modifiers where order_item_id in ${items}`, [locationId]);
  await db.query(`delete from public.inventory_movements where order_item_id in ${items}`, [locationId]);
  await db.query(`delete from public.inventory_movements where inventory_location_id = $1`, [shelfId]);
  await db.query(`delete from public.inventory_levels where inventory_location_id = $1`, [shelfId]);
  await db.query(`delete from public.order_items where fulfillment_group_id in ${groups}`, [locationId]);
  await db.query(`delete from public.order_events where order_id in ${orders}`, [locationId]);
  await db.query(`delete from public.notification_outbox where order_id in ${orders}`, [locationId]);
  await db.query(`delete from public.payments where order_id in ${orders}`, [locationId]);
  await db.query(`delete from private.order_requests where order_id in ${orders}`, [locationId]);
  await db.query(`delete from private.guest_orders where location_id = $1`, [locationId]);
  await db.query(`delete from public.fulfillment_groups where order_id in ${orders}`, [locationId]);
  await db.query(`delete from public.orders where location_id = $1`, [locationId]);
  await db.query(`delete from private.order_counters where location_id = $1`, [locationId]);
  await db.query(
    `delete from public.customers where email_normalized like 'concurrency-%@test.invalid' and auth_user_id is null`,
  );
  await db.query(`delete from public.tax_rates where location_id = $1`, [locationId]);
  for (const table of ["offering_locations", "division_location_hours", "prep_stations", "inventory_locations"]) {
    await db.query(`delete from public.${table} where division_location_id = any($1)`, [[outletId, storeOutletId]]);
  }
  await db.query(`delete from public.division_locations where id = any($1)`, [[outletId, storeOutletId]]);
  await db.query(`delete from public.locations where id = $1`, [locationId]);
  await db.query("commit");
}

// One connection per submission, all released at once, each as the app's server
// placing a guest order (no visitor address: the per-address limit does not apply).
async function submitInParallel(payloads) {
  const clients = await Promise.all(
    payloads.map(async () => {
      const client = new pg.Client({ connectionString: url });
      await client.connect();
      await client.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
      await client.query("set role service_role");
      return client;
    }),
  );
  try {
    return await Promise.allSettled(
      clients.map((client, i) =>
        client
          .query("select api.place_guest_order($1::jsonb, null) as r", [JSON.stringify(payloads[i])])
          .then((res) => res.rows[0].r),
      ),
    );
  } finally {
    await Promise.all(clients.map((client) => client.end()));
  }
}

function check(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`ok - ${message}`);
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();
let failed = false;
try {
  await setup(admin);

  const same = order(randomUUID());
  const first = await submitInParallel(Array.from({ length: PARALLEL }, () => same));
  const rejected = first.filter((r) => r.status === "rejected");
  if (rejected.length > 0) console.error(`# first error: ${rejected[0].reason.message}`);
  check(rejected.length === 0, `${PARALLEL} identical submissions all succeed`);
  const ids = new Set(first.map((r) => r.value.order_id));
  check(ids.size === 1, `${PARALLEL} identical submissions return one order id`);
  const { rows: one } = await admin.query("select count(*)::int n from public.orders where location_id = $1", [
    locationId,
  ]);
  check(one[0].n === 1, "exactly one order exists after identical submissions");

  const second = await submitInParallel(Array.from({ length: PARALLEL }, () => order(randomUUID())));
  check(
    second.every((r) => r.status === "fulfilled"),
    `${PARALLEL} different submissions all succeed`,
  );
  const { rows } = await admin.query(
    `select count(*)::int n, count(distinct daily_number)::int numbers, min(daily_number) lo, max(daily_number) hi
     from public.orders where location_id = $1`,
    [locationId],
  );
  check(
    rows[0].n === PARALLEL + 1 && rows[0].numbers === PARALLEL + 1 && rows[0].hi - rows[0].lo === PARALLEL,
    `${PARALLEL + 1} orders with consecutive, distinct daily numbers`,
  );

  const last = await submitInParallel(Array.from({ length: BUYERS }, () => storeOrder(randomUUID())));
  const sold = last.filter((r) => r.status === "fulfilled");
  const refused = last.filter((r) => r.status === "rejected");
  const other = refused.filter((r) => !/MAKOLA_OUT_OF_STOCK/.test(r.reason.message));
  if (other.length > 0) console.error(`# unexpected error: ${other[0].reason.message}`);
  check(sold.length === 1, `${BUYERS} buyers for the last unit: exactly one order is placed`);
  check(refused.length === BUYERS - 1 && other.length === 0, `the other ${BUYERS - 1} are refused as out of stock`);
  const { rows: shelf } = await admin.query(
    "select on_hand::int n from public.inventory_levels where inventory_location_id = $1 and variant_id = $2",
    [shelfId, WATER_VARIANT],
  );
  check(shelf[0]?.n === 0, "the shelf ends at 0, never below");
} catch (error) {
  failed = true;
  console.error(`not ok - ${error.message}`);
} finally {
  try {
    await cleanup(admin);
  } catch (error) {
    failed = true;
    console.error(`cleanup failed: ${error.message}`);
  }
  await admin.end();
}
process.exit(failed ? 1 : 0);
