import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Reports (M3.4, FR-M-12, ADR-078). A guest order is placed and handed over today; the
 * Kitchen manager's report for today shows the figures the order tables hold, the By item
 * export carries the same net sales, and Kitchen staff are refused. Someone who runs the Store too
 * sees both added together, or one side (ADR-093).
 */

test.describe.configure({ mode: "serial" });

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const OUTLET = id("a0c1");
const STORE = id("a0c2");
const customer = `Report ${Date.now().toString(36)}`;
const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
let manager: Page;

/** Today's sales straight from the order tables, on the outlets' local day; an order counts once. */
async function todayFromTables(outlets = [OUTLET]) {
  const { rows } = await sql(
    `select count(distinct g.order_id)::int as orders,
            coalesce(sum(g.subtotal_cents - g.discount_cents), 0)::int as net,
            coalesce(sum(g.total_cents), 0)::int as total
     from public.fulfillment_groups g
     join public.division_locations dl on dl.id = g.division_location_id
     join public.locations l on l.id = dl.location_id
     where g.division_location_id = any ($1::uuid[]) and g.status = 'completed'
       and (g.completed_at at time zone l.timezone)::date = (now() at time zone l.timezone)::date`,
    [outlets],
  );
  return rows[0] as { orders: number; net: number; total: number };
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  const restore = await openAllDay([OUTLET]);
  try {
    // Two Chilled Sobolo, placed as a guest, then accepted, ready and handed over now.
    await sql(
      `select api.place_order(jsonb_build_object(
         'channel', 'online', 'origin_app', 'kitchen', 'location_id', $1::uuid,
         'customer', jsonb_build_object('name', $2::text, 'email', 'report@example.test'),
         'idempotency_key', gen_random_uuid(),
         'groups', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'method', 'pickup',
                                     'scheduled_for', api.pickup_times('kitchen') -> 'slots' ->> 0)),
         'lines', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'offering_id', $4::uuid,
                                    'variant_id', $5::uuid, 'quantity', 2))))`,
      [id("1"), customer, id("d1"), id("d0016"), id("c0151")],
    );
  } finally {
    await restore();
  }
  await sql(
    `update public.fulfillment_groups g
     set status = 'completed', hold_reason = null, accepted_at = now() - interval '20 minutes',
         ready_at = now() - interval '5 minutes', completed_at = now()
     from public.orders o where o.id = g.order_id and o.contact_name = $1`,
    [customer],
  );
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
  // A page of its own context, as axe needs (it opens a second page to finish its run).
  manager = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await signInStaff(manager, "admin", "kmanager", "/reports?range=today");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=today`);
});

test.afterAll(async () => {
  await manager?.context().close();
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
});

test("today's key figures and money match the order tables", async () => {
  const expected = await todayFromTables();
  expect(expected.orders).toBeGreaterThan(0);
  await expect(manager.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  const figures = manager.getByRole("region", { name: "Key figures" });
  await expect(figures).toContainText(`Net sales${usd(expected.net)}`);
  await expect(figures).toContainText(`Orders${expected.orders}`);
  const money = manager.getByRole("region", { name: "Money" });
  await expect(money).toContainText(`Total taken${usd(expected.total)}`);
  await expect(manager.getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
});

test("the chart reads out a day from the keyboard", async () => {
  const chart = manager.getByRole("group", { name: "Net sales by day" });
  await chart.focus();
  await manager.keyboard.press("End");
  await expect(chart.getByRole("status")).toContainText(/orders?/);
});

test("By item lists the order's item and its export carries the same net sales", async () => {
  const expected = await todayFromTables();
  await manager.getByRole("tab", { name: "By item" }).click();
  const panel = manager.getByRole("tabpanel");
  await expect(panel.getByRole("row").filter({ hasText: "Chilled Sobolo" })).toBeVisible();
  const download = manager.waitForEvent("download");
  await manager.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^makola-kitchen-by-item-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = (await readFile((await file.path())!, "utf8")).trim().split("\r\n");
  expect(lines[0]).toBe("Item,Size,Sold,Gross,Discounts,Net sales,Tax");
  const net = lines.slice(1).reduce((sum, line) => {
    const cells = line.split(",");
    return sum + Math.round(Number(cells[cells.length - 2]) * 100);
  }, 0);
  expect(net).toBe(expected.net);
});

test("the report passes axe, on every tab", async () => {
  for (const tab of ["By day", "Payments", "Cancellations"]) {
    await manager.getByRole("tab", { name: tab }).click();
    // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
    await manager.emulateMedia({ reducedMotion: "reduce" });
    const results = await new AxeBuilder({ page: manager })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("a range that runs backwards is refused and the last 7 days shown", async () => {
  await manager.goto(`${origin("admin")}/reports?range=custom&from=2026-03-09&to=2026-03-01`);
  await expect(manager.getByText("The start day must come before the end day. Showing the last 7 days.")).toBeVisible();
  await expect(manager.getByRole("combobox", { name: "Range" })).toHaveValue("7d");
});

test("someone who runs both divisions sees them added together, or one", async () => {
  // One order with a Kitchen and a Store part, handed over now.
  const restore = await openAllDay([OUTLET, STORE]);
  const joint = `${customer} both`;
  try {
    await sql(
      `with slot as (
         select min((k #>> '{}')::timestamptz) as at
         from jsonb_array_elements(api.pickup_times('kitchen', 3) -> 'slots') k
         where (k #>> '{}') in (select s #>> '{}' from jsonb_array_elements(api.pickup_times('store', 3) -> 'slots') s)),
       line as (
         select o.division_id, o.id as offering_id, v.id as variant_id
         from public.division_offerings o join public.products p on p.id = o.product_id
         join public.product_variants v on v.product_id = p.id and v.archived_at is null
         where (o.division_id, p.slug) in (($1::uuid, 'bottled-water'), ($2::uuid, 'chin-chin')))
       select api.place_order(jsonb_build_object(
         'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
         'customer', jsonb_build_object('name', $3::text, 'email', 'report@example.test'),
         'groups', jsonb_build_array(
           jsonb_build_object('division_id', $1::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot)),
           jsonb_build_object('division_id', $2::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot))),
         'lines', (select jsonb_agg(jsonb_build_object('division_id', division_id, 'offering_id', offering_id,
                                                       'variant_id', variant_id, 'quantity', 1)) from line)))`,
      [id("d1"), id("d2"), joint],
    );
  } finally {
    await restore();
  }
  await sql(
    `update public.fulfillment_groups g
     set status = 'completed', hold_reason = null, accepted_at = now() - interval '20 minutes',
         ready_at = now() - interval '5 minutes', completed_at = now()
     from public.orders o where o.id = g.order_id and o.contact_name = $1`,
    [joint],
  );
  const role = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
     select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
     where s.username = 'kmanager' and r.key = 'division_manager' and d.code = 'store' returning id`,
  );
  try {
    const [both, kitchen, store] = await Promise.all([
      todayFromTables([OUTLET, STORE]),
      todayFromTables([OUTLET]),
      todayFromTables([STORE]),
    ]);
    expect(both.net).toBe(kitchen.net + store.net);
    expect(both.orders).toBeLessThan(kitchen.orders + store.orders);

    await manager.goto(`${origin("admin")}/reports?range=today`);
    const filter = manager.getByRole("radiogroup", { name: "Kitchen or Store" });
    const figures = manager.getByRole("region", { name: "Key figures" });
    const money = manager.getByRole("region", { name: "Money" });
    const shows = async (expected: typeof both) => {
      await expect(figures).toContainText(`Net sales${usd(expected.net)}`);
      await expect(figures).toContainText(`Orders${expected.orders}Average order`);
      await expect(money).toContainText(`Total taken${usd(expected.total)}`);
    };
    await expect(manager.getByText("Kitchen and Store sales, counted")).toBeVisible();
    await shows(both);
    await manager.getByRole("tab", { name: "By item" }).click();
    const rows = manager.getByRole("tabpanel").getByRole("row");
    await expect(rows.filter({ hasText: "Chin Chin" })).toContainText("Store");
    await expect(rows.filter({ hasText: "Chilled Sobolo" })).toContainText("Kitchen");
    const download = manager.waitForEvent("download");
    await manager.getByRole("button", { name: "Export CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^makola-all-by-item-/);

    // One side at a time; the range and the open tab stay.
    await filter.getByRole("radio", { name: "Store", exact: true }).click();
    await expect(manager).toHaveURL(`${origin("admin")}/reports?show=store&range=today`);
    await shows(store);
    await expect(rows.filter({ hasText: "Chilled Sobolo" })).toHaveCount(0);
    await filter.getByRole("radio", { name: "Kitchen", exact: true }).click();
    await shows(kitchen);
    await manager.getByRole("combobox", { name: "Range" }).selectOption("7d");
    await expect(manager).toHaveURL(`${origin("admin")}/reports?show=kitchen&range=7d`);

    // An old address arrives with its division and its range.
    await manager.goto(`${origin("admin")}/store/reports?range=today`);
    await expect(manager).toHaveURL(`${origin("admin")}/reports?show=store&range=today`);
    await shows(store);
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [role.rows[0].id]);
  }
});

test("Kitchen staff cannot see reports", async ({ browser }) => {
  const staff = await browser.newPage();
  await signInStaff(staff, "admin", "kstaff", "/reports");
  await expect(staff).toHaveURL(`${origin("admin")}/reports`);
  await expect(staff.getByText("Reports are for managers.", { exact: false })).toBeVisible();
  await expect(staff.getByRole("region", { name: "Key figures" })).toHaveCount(0);
  await staff.close();
});
