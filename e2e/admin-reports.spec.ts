import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { returnSold } from "./receive-helpers";

/**
 * Reports (M3.4, FR-M-12, ADR-078). A guest order is placed and handed over today; the
 * Kitchen manager's report for today shows the figures the order tables hold, the By item
 * export carries the same net sales, and Kitchen staff are refused. Someone who runs the Store too
 * sees both added together, or one side (ADR-093). A bar of the chart opens into its days or hours
 * and the whole page follows it (ADR-120).
 */

test.describe.configure({ mode: "serial" });

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const OUTLET = id("a0c1");
const STORE = id("a0c2");
const customer = `Report ${Date.now().toString(36)}`;
const joint = `${customer} both`;
/** Its own address: online orders are limited per email. */
const email = `${customer.replace(" ", "-").toLowerCase()}@example.test`;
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

/** Today at the outlet, and this month's sales from the order tables. */
async function monthFromTables() {
  const { rows } = await sql(
    `select to_char(now() at time zone l.timezone, 'YYYY-MM-DD') as today,
            coalesce(sum(g.subtotal_cents - g.discount_cents), 0)::int as net
     from public.locations l
     join public.division_locations dl on dl.location_id = l.id and dl.id = $1::uuid
     left join public.fulfillment_groups g on g.division_location_id = dl.id and g.status = 'completed'
       and date_trunc('month', g.completed_at at time zone l.timezone) = date_trunc('month', now() at time zone l.timezone)
     group by l.timezone`,
    [OUTLET],
  );
  return rows[0] as { today: string; net: number };
}

const chartOf = (page: Page, unit: "month" | "day" | "hour") =>
  page.getByRole("group", { name: `Net sales by ${unit}` });
const centsIn = (text: string) => Math.round(Number(/\$([\d,]+\.\d{2})/.exec(text)![1]!.replaceAll(",", "")) * 100);
/** Every bar's net sales, as a screen reader finds them. */
const barsIn = async (chart: Locator) => (await chart.getByRole("listitem").allTextContents()).map(centsIn);
/** Net sales in the open table, by day or by hour. */
const netInTable = async (page: Page) =>
  (await page.getByRole("tabpanel").locator("tbody tr td:nth-child(3)").allTextContents()).map(centsIn);
const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);
/** The middle of the last of n bars, just above the axis (the plot is inset 56px and 8px). */
async function lastBar(chart: Locator, n: number) {
  const box = (await chart.locator("svg").first().boundingBox())!;
  const band = (box.width - 64) / n;
  return { x: box.x + 56 + band * (n - 0.5), y: box.y + box.height - 40 };
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  const restore = await openAllDay([OUTLET]);
  try {
    // Two Chilled Sobolo, placed as a guest, then accepted, ready and handed over now.
    await sql(
      `select api.place_order(jsonb_build_object(
         'channel', 'online', 'origin_app', 'kitchen', 'location_id', $1::uuid,
         'customer', jsonb_build_object('name', $2::text, 'email', $6::text),
         'idempotency_key', gen_random_uuid(),
         'groups', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'method', 'pickup',
                                     'scheduled_for', api.pickup_times('kitchen') -> 'slots' ->> 0)),
         'lines', jsonb_build_array(jsonb_build_object('division_id', $3::uuid, 'offering_id', $4::uuid,
                                    'variant_id', $5::uuid, 'quantity', 2))))`,
      [id("1"), customer, id("d1"), id("d0016"), id("c0151"), email],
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
  await returnSold(joint);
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
  await manager.goto(`${origin("admin")}/reports?range=7d`);
  const chart = chartOf(manager, "day");
  await chart.focus();
  await manager.keyboard.press("End");
  await expect(chart.getByRole("status")).toContainText(/orders?/);
});

test("a bar opens into its days, then its hours, and back, and the whole page follows", async () => {
  const [{ today, net: monthNet }, { net: todayNet }] = await Promise.all([monthFromTables(), todayFromTables()]);
  const month = today.slice(0, 7);
  const figures = manager.getByRole("region", { name: "Key figures" });
  await manager.goto(`${origin("admin")}/reports`);
  await manager.getByRole("combobox", { name: "Range" }).selectOption("12m");
  const months = chartOf(manager, "month");
  await expect(months.getByRole("listitem")).toHaveCount(12);
  expect((await barsIn(months)).at(-1)).toBe(monthNet);
  const card = manager.locator("section", { has: manager.getByRole("heading", { name: /^Net sales by/ }) });
  const size = (await card.boundingBox())!;

  // The month opens into its days, up to today, and they add up to it.
  const inMonth = await lastBar(months, 12);
  await manager.mouse.click(inMonth.x, inMonth.y);
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=12m&open=${month}`);
  const days = chartOf(manager, "day");
  const dayCount = Number(today.slice(8));
  await expect(days.getByRole("listitem")).toHaveCount(dayCount);
  const byDay = await barsIn(days);
  expect(sum(byDay)).toBe(monthNet);
  expect(byDay.at(-1)).toBe(todayNet);
  await expect(figures).toContainText(`Net sales${usd(monthNet)}`);
  await expect(manager.getByRole("combobox", { name: "Range" })).toHaveValue("12m");
  expect(await card.boundingBox()).toEqual(size);

  // Today opens into its hours, the empty ones too.
  const inDay = await lastBar(days, dayCount);
  await manager.mouse.click(inDay.x, inDay.y);
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=12m&open=${today}`);
  await expect(chartOf(manager, "hour")).toBeVisible();
  await expect(figures).toContainText(`Net sales${usd(todayNet)}`);
  expect(await card.boundingBox()).toEqual(size);
  const { rows } = await sql(
    `select extract(epoch from (($1::date + 1)::timestamp at time zone l.timezone)
                             - ($1::date::timestamp at time zone l.timezone))::int / 3600 as hours
     from public.locations l join public.division_locations dl on dl.location_id = l.id where dl.id = $2::uuid`,
    [today, OUTLET],
  );
  await expect(manager.getByRole("tab", { name: "By hour" })).toHaveAttribute("aria-selected", "true");
  const byHour = await netInTable(manager);
  expect(byHour).toHaveLength(rows[0].hours);
  expect(sum(byHour)).toBe(todayNet);
  const download = manager.waitForEvent("download");
  await manager.getByRole("button", { name: "Export as CSV" }).click();
  expect((await download).suggestedFilename()).toBe(`makola-kitchen-by-hour-${today}-to-${today}.csv`);
  // An hour is the finest level: a click there goes nowhere.
  await expect(chartOf(manager, "hour").getByRole("listitem")).toHaveCount(0);

  // Back one step at a time, by the button and by the browser.
  await manager.getByRole("button", { name: /Back to/ }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=12m&open=${month}`);
  await expect(chartOf(manager, "day")).toBeFocused();
  await manager.getByRole("button", { name: /Back to/ }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=12m`);
  await expect(manager.getByRole("button", { name: /Back to/ })).toHaveCount(0);
  await manager.goBack();
  await expect(chartOf(manager, "day").getByRole("listitem")).toHaveCount(dayCount);

  // A new range closes what was open.
  await manager.getByRole("combobox", { name: "Range" }).selectOption("7d");
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=7d`);
});

test("the keyboard opens a bar and goes back to it", async () => {
  const { today } = await monthFromTables();
  await manager.goto(`${origin("admin")}/reports?range=30d`);
  await chartOf(manager, "day").focus();
  await manager.keyboard.press("End");
  await manager.keyboard.press("Enter");
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=30d&open=${today}`);
  await expect(chartOf(manager, "hour")).toBeFocused();
  await expect(chartOf(manager, "hour")).toHaveAccessibleDescription(/Escape goes back to/);
  await manager.keyboard.press("Escape");
  await expect(manager).toHaveURL(`${origin("admin")}/reports?range=30d`);
  // The arrows carry on from the day one came out of: End was today, so left is yesterday.
  await manager.keyboard.press("ArrowLeft");
  await expect(chartOf(manager, "day").getByRole("status")).toContainText(
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(today)),
  );
});

test("a tap opens a bar on a phone", async ({ browser }) => {
  const { today } = await monthFromTables();
  const context = await browser.newContext({
    storageState: await manager.context().storageState(),
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    const phone = await context.newPage();
    await phone.goto(`${origin("admin")}/reports?range=7d`);
    const days = chartOf(phone, "day");
    await expect(days.getByRole("listitem")).toHaveCount(7);
    await days.scrollIntoViewIfNeeded();
    const at = await lastBar(days, 7);
    await phone.touchscreen.tap(at.x, at.y);
    await expect(phone).toHaveURL(`${origin("admin")}/reports?range=7d&open=${today}`);
    await expect(chartOf(phone, "hour")).toBeVisible();
    // Nothing sticks out of the page's side.
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});

test("By item lists the order's item and its export carries the same net sales", async () => {
  const expected = await todayFromTables();
  await manager.goto(`${origin("admin")}/reports?range=today`);
  await manager.getByRole("tab", { name: "By item" }).click();
  const panel = manager.getByRole("tabpanel");
  await expect(panel.getByRole("row").filter({ hasText: "Chilled Sobolo" })).toBeVisible();
  const download = manager.waitForEvent("download");
  await manager.getByRole("button", { name: "Export as CSV" }).click();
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
  const { today } = await monthFromTables();
  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await manager.emulateMedia({ reducedMotion: "reduce" });
  for (const [query, tab] of [
    ["range=12m", "By day"],
    [`range=12m&open=${today.slice(0, 7)}`, "Payments"],
    [`range=12m&open=${today}`, "By hour"],
    [`range=12m&open=${today}`, "Cancellations"],
  ]) {
    await manager.goto(`${origin("admin")}/reports?${query}`);
    await manager.getByRole("tab", { name: tab }).click();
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
         'customer', jsonb_build_object('name', $3::text, 'email', $4::text),
         'groups', jsonb_build_array(
           jsonb_build_object('division_id', $1::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot)),
           jsonb_build_object('division_id', $2::uuid, 'method', 'pickup', 'scheduled_for', (select at from slot))),
         'lines', (select jsonb_agg(jsonb_build_object('division_id', division_id, 'offering_id', offering_id,
                                                       'variant_id', variant_id, 'quantity', 1)) from line)))`,
      [id("d1"), id("d2"), joint, email],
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
    const filter = manager.getByRole("combobox", { name: "Kitchen or Store" });
    const figures = manager.getByRole("region", { name: "Key figures" });
    const money = manager.getByRole("region", { name: "Money" });
    const shows = async (expected: typeof both) => {
      await expect(figures).toContainText(`Net sales${usd(expected.net)}`);
      await expect(figures).toContainText(`Orders${expected.orders}Average order`);
      await expect(money).toContainText(`Total taken${usd(expected.total)}`);
    };
    await expect(filter).toHaveValue("all");
    await shows(both);
    await manager.getByRole("tab", { name: "By item" }).click();
    const rows = manager.getByRole("tabpanel").getByRole("row");
    await expect(rows.filter({ hasText: "Chin Chin" })).toContainText("Store");
    await expect(rows.filter({ hasText: "Chilled Sobolo" })).toContainText("Kitchen");
    const download = manager.waitForEvent("download");
    await manager.getByRole("button", { name: "Export as CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^makola-all-by-item-/);

    // The hours of today, for both and for each side, add up to the day (ADR-120).
    const { today } = await monthFromTables();
    await manager.getByRole("tab", { name: "By hour" }).click();
    expect(sum(await netInTable(manager))).toBe(both.net);
    await manager.goto(`${origin("admin")}/reports?range=7d&open=${today}`);
    for (const [side, expected] of [
      ["store", store],
      ["kitchen", kitchen],
    ] as const) {
      await filter.selectOption(side);
      // The opened day stays open.
      await expect(manager).toHaveURL(`${origin("admin")}/reports?show=${side}&range=7d&open=${today}`);
      await shows(expected);
      expect(sum(await netInTable(manager))).toBe(expected.net);
    }
    await manager.goto(`${origin("admin")}/reports?range=today`);
    await manager.getByRole("tab", { name: "By item" }).click();

    // One side at a time; the range and the open tab stay.
    await filter.selectOption("store");
    await expect(manager).toHaveURL(`${origin("admin")}/reports?show=store&range=today`);
    await shows(store);
    await expect(rows.filter({ hasText: "Chilled Sobolo" })).toHaveCount(0);
    await filter.selectOption("kitchen");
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
