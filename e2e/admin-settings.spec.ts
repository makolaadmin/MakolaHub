import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Admin → Opening hours and Ordering (M3.1, ADR-066). The Kitchen manager (`kmanager`,
 * two-step verification) changes the week, a special day, the ordering settings and
 * pauses online orders; the checkout's pickup times (api.pickup_times, read on every
 * request) follow at once and the till keeps selling. Kitchen staff see the pages
 * read-only. Everything changed is put back afterwards.
 */

test.describe.configure({ mode: "serial" });

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
let manager: Page;
let saved: { settings: Record<string, unknown>; hours: unknown[] };

/** The checkout's view of the Kitchen (what the storefront asks for at checkout). */
const pickupTimes = async () =>
  (await sql("select api.pickup_times('kitchen', 7) as t")).rows[0].t as {
    paused: boolean;
    slots: string[];
    timezone: string;
    prep_minutes_max: number;
  };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  const settings = await sql(
    `select online_ordering_enabled, pos_enabled, allow_guest_checkout, prep_minutes_min, prep_minutes_max,
            last_order_cutoff_minutes, customer_cancel_window_minutes, collection_deadline_minutes,
            require_payment_before_handover, allowed_pos_methods::text[] as allowed_pos_methods, ordering_paused_until,
            delivery_minimum_cents, free_delivery_threshold_cents, delivery_origin_latitude, delivery_origin_longitude,
            auto_accept_online, auto_accept_pos
     from public.division_locations where id = $1`,
    [OUTLET],
  );
  const hours = await sql(
    "select weekday, opens_at::text, closes_at::text from public.division_location_hours where division_location_id = $1",
    [OUTLET],
  );
  saved = { settings: settings.rows[0], hours: hours.rows };
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
  manager = await browser.newPage();
  await signInStaff(manager, "admin", "kmanager", "/kitchen/hours");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/kitchen/hours`);
});

test.afterAll(async () => {
  await manager?.close();
  const s = saved.settings;
  await sql(
    `update public.division_locations
     set online_ordering_enabled = $2, pos_enabled = $3, allow_guest_checkout = $4, prep_minutes_min = $5,
         prep_minutes_max = $6, last_order_cutoff_minutes = $7, customer_cancel_window_minutes = $8,
         collection_deadline_minutes = $9, require_payment_before_handover = $10,
         allowed_pos_methods = $11::public.fulfillment_method[], ordering_paused_until = $12
     where id = $1`,
    [
      OUTLET,
      s.online_ordering_enabled,
      s.pos_enabled,
      s.allow_guest_checkout,
      s.prep_minutes_min,
      s.prep_minutes_max,
      s.last_order_cutoff_minutes,
      s.customer_cancel_window_minutes,
      s.collection_deadline_minutes,
      s.require_payment_before_handover,
      s.allowed_pos_methods,
      s.ordering_paused_until,
    ],
  );
  await sql(
    `update public.division_locations
     set delivery_minimum_cents = $2, free_delivery_threshold_cents = $3, delivery_origin_latitude = $4,
         delivery_origin_longitude = $5
     where id = $1`,
    [
      OUTLET,
      s.delivery_minimum_cents,
      s.free_delivery_threshold_cents,
      s.delivery_origin_latitude,
      s.delivery_origin_longitude,
    ],
  );
  await sql("update public.division_locations set auto_accept_online = $2, auto_accept_pos = $3 where id = $1", [
    OUTLET,
    s.auto_accept_online,
    s.auto_accept_pos,
  ]);
  await sql("delete from public.delivery_fee_tiers where division_location_id = $1", [OUTLET]);
  await sql("delete from public.division_location_hours where division_location_id = $1", [OUTLET]);
  await sql(
    `insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
     select $1, (h ->> 'weekday')::smallint, (h ->> 'opens_at')::time, (h ->> 'closes_at')::time
     from jsonb_array_elements($2::jsonb) h`,
    [OUTLET, JSON.stringify(saved.hours)],
  );
  await sql(
    "delete from public.division_location_special_hours where division_location_id = $1 and note like 'e2e %'",
    [OUTLET],
  );
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
});

test("the week: closing Sundays is saved, audited and followed by checkout", async () => {
  // Open every day first, so the change is ours.
  await sql("delete from public.division_location_hours where division_location_id = $1", [OUTLET]);
  await sql(
    `insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
     select $1, d, '09:00', '21:00' from generate_series(0, 6) d`,
    [OUTLET],
  );
  await manager.reload();
  const save = manager.getByRole("button", { name: "Save changes" });
  await expect(save).toBeDisabled();
  // The address is the location's, shared with the Store: a Kitchen manager sees it, read-only (ADR-075).
  await expect(manager.getByRole("heading", { name: "Business", level: 1 })).toBeVisible();
  await expect(manager.getByLabel("Street address")).toHaveValue(/Bellfort/);
  await expect(manager.getByLabel("Street address")).toBeDisabled();
  await manager.getByRole("switch", { name: "Sunday open" }).click();
  await expect(manager.getByText("Closed all day")).toBeVisible();
  await save.click();
  await expect(manager.getByText("Opening hours saved.")).toBeVisible();
  await expect(save).toBeDisabled();

  expect(
    (
      await sql(
        "select count(*)::int as n from public.division_location_hours where division_location_id = $1 and weekday = 0",
        [OUTLET],
      )
    ).rows[0].n,
  ).toBe(0);
  expect(
    (
      await sql(
        "select count(*)::int as n from public.audit_logs where action = 'outlet.hours_saved' and entity_id = $1 and occurred_at > now() - interval '1 minute'",
        [OUTLET],
      )
    ).rows[0].n,
  ).toBeGreaterThan(0);
  const times = await pickupTimes();
  const sundays = times.slots.filter(
    (t) =>
      new Intl.DateTimeFormat("en-US", { timeZone: times.timezone, weekday: "short" }).format(new Date(t)) === "Sun",
  );
  expect(sundays).toEqual([]);
});

test("a special day closes the Kitchen on that date, then is removed", async () => {
  const date = (
    await sql(
      "select to_char((now() at time zone l.timezone)::date + 2, 'YYYY-MM-DD') as d from public.locations l join public.division_locations dl on dl.location_id = l.id where dl.id = $1",
      [OUTLET],
    )
  ).rows[0].d as string;
  await manager.getByRole("button", { name: "Add a special day" }).click();
  const dialog = manager.getByRole("dialog", { name: "Add a special day" });
  // Pick the date on the dialog's calendar, a month ahead if need be.
  const label = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  const day = dialog.getByRole("button", { name: label, exact: true });
  if (!(await day.isVisible())) await dialog.getByRole("button", { name: "Next month" }).click();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await dialog.getByLabel("Note").fill("e2e closed");
  await dialog.getByRole("button", { name: "Save day" }).click();
  await expect(dialog).toBeHidden();
  const row = manager.getByRole("listitem").filter({ hasText: "e2e closed" });
  await expect(row).toContainText("Closed");

  const times = await pickupTimes();
  const local = (t: string) => new Intl.DateTimeFormat("en-CA", { timeZone: times.timezone }).format(new Date(t));
  expect(times.slots.filter((t) => local(t) === date)).toEqual([]);

  await row.getByRole("button", { name: /^Actions for/ }).click();
  await manager.getByRole("menuitem", { name: "Remove" }).click();
  await expect(row).toBeHidden();
  expect((await pickupTimes()).slots.some((t) => local(t) === date)).toBe(true);
});

test("ordering: the prep estimate is saved and checkout uses it", async () => {
  await manager.goto(`${origin("admin")}/kitchen/ordering`);
  await manager.getByLabel("Prep to (min)").fill("45");
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  expect((await pickupTimes()).prep_minutes_max).toBe(45);
});

test("pausing online orders stops the website at once, not the till", async () => {
  // This run's rows only: another run of the suite may have paused the outlet a moment ago.
  const started = new Date(Date.now() - 1000).toISOString();
  await manager.getByRole("button", { name: "Pause online orders" }).click();
  await manager.getByRole("menuitem", { name: "Until I reopen" }).click();
  await expect(manager.getByText("Paused until you reopen")).toBeVisible();
  const paused = await pickupTimes();
  expect(paused.paused).toBe(true);
  expect(paused.slots).toEqual([]);
  expect(
    (await sql("select pos_enabled from public.division_locations where id = $1", [OUTLET])).rows[0].pos_enabled,
  ).toBe(true);

  await manager.getByRole("button", { name: "Reopen now" }).click();
  await expect(manager.getByText("Online orders reopened.")).toBeVisible();
  expect((await pickupTimes()).paused).toBe(false);
  expect(
    (
      await sql(
        "select count(*)::int as n from public.audit_logs where action in ('outlet.ordering_paused', 'outlet.ordering_resumed') and entity_id = $1 and occurred_at >= $2",
        [OUTLET, started],
      )
    ).rows[0].n,
  ).toBe(2);
});

test("delivery: the manager sets distances and fees; delivery stays off", async () => {
  await manager.goto(`${origin("admin")}/kitchen/ordering`);
  const card = manager.getByRole("region", { name: "Delivery" });
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  await card.getByLabel("Kitchen location").fill("29.65, -95.55");
  await card.getByRole("button", { name: "Add a distance" }).click();
  await card.getByLabel("Distance 1, miles").fill("3");
  await card.getByLabel("Distance 1, fee in dollars").fill("2.99");
  await card.getByRole("button", { name: "Add a distance" }).click();
  await card.getByLabel("Distance 2, miles").fill("8");
  await card.getByLabel("Distance 2, fee in dollars").fill("5");
  await card.getByLabel("Free from ($)").fill("35");
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  const tiers = await sql(
    "select up_to_miles::float as miles, fee_cents::int as fee from public.delivery_fee_tiers where division_location_id = $1 order by 1",
    [OUTLET],
  );
  expect(tiers.rows).toEqual([
    { miles: 3, fee: 299 },
    { miles: 8, fee: 500 },
  ]);
  const outlet = await sql(
    "select delivery_enabled, free_delivery_threshold_cents::int as free from public.division_locations where id = $1",
    [OUTLET],
  );
  expect(outlet.rows[0]).toEqual({ delivery_enabled: false, free: 3500 });
});

test("accepting orders: the manager turns on auto-accept for online orders (M3.8, R-46)", async () => {
  await manager.goto(`${origin("admin")}/kitchen/ordering`);
  const card = manager.getByRole("region", { name: "Accepting orders" });
  const online = card.getByRole("switch", { name: "Accept online orders automatically" });
  await expect(online).not.toBeChecked();
  await online.click();
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  const row = await sql("select auto_accept_online, auto_accept_pos from public.division_locations where id = $1", [
    OUTLET,
  ]);
  expect(row.rows[0]).toEqual({ auto_accept_online: true, auto_accept_pos: saved.settings.auto_accept_pos });
  // The till rule is the location's, shared with the Store: a Kitchen-only manager sees it but cannot change it.
  const handover = manager.getByRole("complementary", { name: "Payment and handover" });
  await expect(handover.getByRole("switch", { name: "Registered tills only" })).toBeDisabled();
  await expect(handover.getByText("Shared with the Store.")).toBeVisible();
});

test("Kitchen staff see the settings read-only, but pause and reopen online orders", async ({ browser }) => {
  const staff = await browser.newPage();
  await signInStaff(staff, "admin", "kstaff", "/kitchen/ordering");
  await expect(staff.getByRole("heading", { name: "Ordering", exact: true })).toBeVisible();
  await expect(staff.getByText("View only. You can pause online orders.")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(staff.getByRole("switch", { name: /Online ordering/ })).toBeDisabled();
  // ADR-069: but they pause online orders in a rush, and reopen them.
  await staff.getByRole("button", { name: "Pause online orders" }).click();
  await staff.getByRole("menuitem", { name: "15 minutes" }).click();
  await expect(staff.getByText(/^Paused until/)).toBeVisible();
  expect((await pickupTimes()).paused).toBe(true);
  await staff.getByRole("button", { name: "Reopen now" }).click();
  await expect(staff.getByText("Online orders reopened.")).toBeVisible();
  expect((await pickupTimes()).paused).toBe(false);
  await staff.close();
});
