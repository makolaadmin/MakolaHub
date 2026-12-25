import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Admin → Opening hours and Ordering (M3.1, ADR-066). The Kitchen manager (`kmanager`,
 * two-step verification) changes the week, a special day, the ordering settings and
 * pauses online orders; the checkout's pickup times (api.pickup_times, read on every
 * request) follow at once and the till keeps selling. Kitchen staff see the pages
 * read-only. Settings (ADR-107) is the admin's: the contact details, which the customer sites
 * then show, and sales tax (migration 0060). `kmanager` is made an admin for those tests
 * only, so the admin's own authenticator is never touched. Everything is put back afterwards.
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
  manager = await (await browser.newContext()).newPage();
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
  await manager?.context().close();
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
  // The phone and the address are shared with the Store, so they are in Settings only (ADR-107).
  await expect(manager.getByRole("heading", { name: "Opening hours", level: 1 })).toBeVisible();
  await expect(manager.getByLabel("Street address")).toHaveCount(0);
  await expect(manager.getByLabel("Time zone")).toHaveCount(0);
  await manager.getByRole("switch", { name: "Sunday open" }).click();
  await expect(
    manager.getByRole("listitem").filter({ hasText: "Sunday" }).getByText("Closed", { exact: true }),
  ).toBeVisible();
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
  await manager.getByRole("button", { name: "Add special day" }).click();
  const dialog = manager.getByRole("dialog", { name: "Add special day" });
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
  await manager.getByLabel("Prep to").fill("45");
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  expect((await pickupTimes()).prep_minutes_max).toBe(45);
});

test("pausing online orders stops the website at once, not the till", async () => {
  // This run's rows only: another run of the suite may have paused the outlet a moment ago.
  const started = new Date(Date.now() - 1000).toISOString();
  await manager.getByRole("button", { name: "Pause online orders" }).click();
  await manager.getByRole("menuitem", { name: "Until I reopen" }).click();
  await expect(manager.getByText("Paused until you reopen", { exact: true })).toBeVisible();
  const paused = await pickupTimes();
  expect(paused.paused).toBe(true);
  expect(paused.slots).toEqual([]);
  expect(
    (await sql("select pos_enabled from public.division_locations where id = $1", [OUTLET])).rows[0].pos_enabled,
  ).toBe(true);

  await manager.getByRole("button", { name: "Reopen" }).click();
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
  const card = manager.getByRole("region", { name: "Accept automatically" });
  const online = card.getByRole("switch", { name: "Online orders" });
  await expect(online).not.toBeChecked();
  await online.click();
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  const row = await sql("select auto_accept_online, auto_accept_pos from public.division_locations where id = $1", [
    OUTLET,
  ]);
  expect(row.rows[0]).toEqual({ auto_accept_online: true, auto_accept_pos: saved.settings.auto_accept_pos });
  // The till rule is the location's, shared with the Store: it is in Settings (ADR-107).
  await expect(manager.getByRole("switch", { name: "Payment first" })).toBeVisible();
  await expect(manager.getByRole("switch", { name: "Registered tills only" })).toHaveCount(0);
});

test("Kitchen staff see the settings read-only, but pause and reopen online orders", async ({ browser }) => {
  const staff = await browser.newPage();
  await signInStaff(staff, "admin", "kstaff", "/kitchen/ordering");
  await expect(staff.getByRole("heading", { name: "Ordering", exact: true })).toBeVisible();
  await expect(staff.getByText("View only.")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(staff.getByRole("switch", { name: /Online ordering/ })).toBeDisabled();
  // ADR-069: but they pause online orders in a rush, and reopen them.
  await staff.getByRole("button", { name: "Pause online orders" }).click();
  await staff.getByRole("menuitem", { name: "15 minutes" }).click();
  await expect(staff.getByText(/^Paused until/)).toBeVisible();
  expect((await pickupTimes()).paused).toBe(true);
  await staff.getByRole("button", { name: "Reopen" }).click();
  await expect(staff.getByText("Online orders reopened.")).toBeVisible();
  expect((await pickupTimes()).paused).toBe(false);
  await staff.close();
});

/** kmanager as an admin while `work` runs, signed in with the authenticator code already. */
async function asAdmin(work: () => Promise<void>) {
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select s.id, r.id from public.staff_members s, public.roles r
     where s.username = 'kmanager' and r.key = 'platform_admin' returning id`,
  );
  try {
    await work();
  } finally {
    await sql("delete from public.staff_role_assignments where id = $1", [rows[0].id]);
  }
}

test("settings: the admin changes the phone and the address, and the customer sites show them", async ({ browser }) => {
  test.setTimeout(90_000);
  // A Kitchen manager has no Settings: no link, and the address is refused.
  await manager.goto(`${origin("admin")}/kitchen/hours`);
  const rail = manager.getByRole("navigation", { name: "Admin" });
  await expect(rail.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await manager.goto(`${origin("admin")}/platform`);
  await expect(manager.getByLabel("Street address")).toHaveCount(0);

  const where = "id = (select location_id from public.division_locations where id = $1)";
  const read = async () =>
    (
      await sql(
        `select phone_e164, address_line2, require_registered_pos_terminal as tills from public.locations where ${where}`,
        [OUTLET],
      )
    ).rows[0] as { phone_e164: string | null; address_line2: string | null; tills: boolean };
  const before = await read();
  const visitor = await browser.newPage();
  try {
    await asAdmin(async () => {
      await manager.goto(`${origin("admin")}/kitchen/hours`);
      await rail.getByRole("button", { name: "Administration" }).click();
      await rail.getByRole("link", { name: "Settings", exact: true }).click();
      await expect(manager).toHaveURL(`${origin("admin")}/platform`);
      await expect(manager.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
      const save = manager.getByRole("button", { name: "Save changes" });
      await expect(save).toBeDisabled();

      // A mistake is named, its box takes the focus, and nothing is saved.
      const phone = manager.getByLabel("Phone");
      await phone.fill("12");
      await save.click();
      await expect(manager.getByText("Enter a valid phone number.")).toBeVisible();
      await expect(phone).toBeFocused();
      expect(await read()).toEqual(before);

      await phone.fill("(713) 555-0142");
      await manager.getByLabel("Suite, unit").fill("Suite 9");
      await manager.getByRole("switch", { name: "Registered tills only" }).click();
      await save.click();
      await expect(manager.getByText("Settings saved.")).toBeVisible();
      await expect(save).toBeDisabled();
      expect(await read()).toEqual({ phone_e164: "+17135550142", address_line2: "Suite 9", tills: !before.tills });

      await manager.emulateMedia({ reducedMotion: "reduce" });
      const axe = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(axe.violations).toEqual([]);
    });

    for (const app of [null, "kitchen", "store"] as const) {
      await visitor.goto(`${origin(app)}/`);
      await expect(visitor.getByRole("contentinfo").getByRole("link", { name: "(713) 555-0142" })).toHaveAttribute(
        "href",
        "tel:+17135550142",
      );
      await expect(visitor.getByRole("contentinfo")).toContainText("Suite 9");
    }
    await visitor.goto(`${origin(null)}/terms#legal-and-contact`);
    await expect(visitor.getByRole("main").getByText("Phone: (713) 555-0142")).toBeVisible();
  } finally {
    await visitor.close();
    await sql(
      `update public.locations set phone_e164 = $2, address_line2 = $3, require_registered_pos_terminal = $4 where ${where}`,
      [OUTLET, before.phone_e164, before.address_line2, before.tills],
    );
  }
});

test("settings: the admin sees how online card payment stands, and never a key", async () => {
  const STORE =
    "select id from public.division_locations where division_id = (select id from public.divisions where code = 'store')";
  const on = (await sql(`select id::text, card_payments_enabled as on from public.division_locations`)).rows as {
    id: string;
    on: boolean;
  }[];
  // Without Stripe's keys here: with them the card also names the account, which this test does not need.
  test.skip(Boolean(process.env.STRIPE_SECRET_KEY), "Stripe is set up on this computer");
  try {
    await asAdmin(async () => {
      await sql("update public.division_locations set card_payments_enabled = false");
      await manager.goto(`${origin("admin")}/platform`);
      const card = manager.getByRole("region", { name: "Online payments" });
      await expect(card.getByText("Not set up")).toBeVisible();
      await expect(card.getByText("Stripe keys are not set.")).toBeVisible();
      await expect(card.getByText("Off", { exact: true })).toHaveCount(2);
      await expect(card.getByRole("textbox")).toHaveCount(0);
      if (process.env.MAKOLA_SHOTS) {
        await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/payments-off.png`, fullPage: true });
      }

      // Switched on with no keys behind it: customers cannot pay, so it says so.
      await sql(`update public.division_locations set card_payments_enabled = true where id in (${STORE})`);
      await manager.reload();
      await expect(card.getByText("Card payment is on, but customers cannot pay by card.")).toBeVisible();
      await manager.emulateMedia({ reducedMotion: "reduce" });
      const axe = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(axe.violations).toEqual([]);
      if (process.env.MAKOLA_SHOTS) {
        await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/payments-on.png`, fullPage: true });
        await manager.setViewportSize({ width: 390, height: 844 });
        await card.scrollIntoViewIfNeeded();
        await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/payments-phone.png` });
        await manager.setViewportSize({ width: 1280, height: 720 });
      }
      await card.getByRole("link", { name: "Kitchen card payment" }).click();
      await expect(manager).toHaveURL(`${origin("admin")}/kitchen/ordering`);
      await expect(manager.getByRole("heading", { name: "Card payment" })).toBeVisible();
    });
  } finally {
    for (const o of on) {
      await sql("update public.division_locations set card_payments_enabled = $2 where id = $1", [o.id, o.on]);
    }
  }
});

test("the customer sites follow the hours and special days in Admin", async ({ browser }) => {
  // The Kitchen is closed today; the Store keeps its hours.
  await sql(
    `insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
     select dl.id, (now() at time zone l.timezone)::date, true, 'e2e closed today'
     from public.division_locations dl join public.locations l on l.id = dl.location_id where dl.id = $1`,
    [OUTLET],
  );
  const visitor = await browser.newPage();
  try {
    await visitor.goto(`${origin("kitchen")}/`);
    await expect(visitor.getByText(/^Closed · opens (tomorrow|\w+day) at /)).toBeVisible();
    // The Kitchen is closed on Sundays since the first test, so the main site prints both.
    await visitor.goto(`${origin(null)}/`);
    const hours = visitor.getByRole("contentinfo");
    await expect(hours.getByText("Kitchen, Monday to Saturday")).toBeVisible();
    await expect(hours.getByText("Store, Monday to Saturday")).toBeVisible();
  } finally {
    await visitor.close();
    await sql(
      "delete from public.division_location_special_hours where division_location_id = $1 and note = 'e2e closed today'",
      [OUTLET],
    );
  }
});

test("sales tax: the admin changes a rate, sees it and changes it back", async () => {
  test.setTimeout(90_000);

  const rates = () =>
    sql(
      `select tr.id::text, tr.rate_bps, tr.effective::text, tr.is_confirmed, tr.note, upper_inf(tr.effective) as current
       from public.tax_rates tr join public.tax_categories tc on tc.id = tr.tax_category_id
       where tc.code = 'prepared_food' and tr.location_id = (select location_id from public.division_locations where id = $1)
       order by lower(tr.effective)`,
      [OUTLET],
    );
  const before = (await rates()).rows as {
    id: string;
    rate_bps: number;
    effective: string;
    is_confirmed: boolean;
    note: string | null;
    current: boolean;
  }[];
  const was = before.find((r) => r.current)!;
  const percent = (bps: number) => String(bps / 100);
  const next = was.rate_bps === 950 ? 925 : 950;
  const admin = manager;
  try {
    await asAdmin(async () => {
      await admin.goto(`${origin("admin")}/platform`);
      const card = admin.getByRole("region", { name: "Sales tax" });
      const row = card
        .getByRole("listitem")
        .filter({ has: admin.getByRole("button", { name: "Edit Prepared food", exact: true }) });
      await expect(row).toContainText(`${percent(was.rate_bps)}%`);
      await expect(row.getByText(was.is_confirmed ? "Confirmed" : "Not confirmed", { exact: true })).toBeVisible();

      // A new rate, confirmed: the row shows it and the old rate stays on record.
      await row.getByRole("button", { name: "Edit Prepared food" }).click();
      const dialog = admin.getByRole("dialog", { name: "Sales tax: Prepared food" });
      await dialog.getByLabel("Rate (%)").fill("abc");
      await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
      await dialog.getByLabel("Rate (%)").fill(percent(next));
      await dialog.getByRole("checkbox", { name: "Confirmed by accountant" }).setChecked(true);
      await dialog.getByLabel("Note").fill("e2e rate");
      // The card and its dialog pass axe (with reduced motion nothing is mid-animation, as a11y.spec).
      await admin.emulateMedia({ reducedMotion: "reduce" });
      const axe = await new AxeBuilder({ page: admin }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(axe.violations).toEqual([]);
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toContainText(`${percent(next)}%`);
      await expect(row.getByText("Confirmed", { exact: true })).toBeVisible();
      const changed = (await rates()).rows;
      expect(changed).toHaveLength(before.length + 1);
      expect(changed.at(-1)).toMatchObject({ rate_bps: next, is_confirmed: true, note: "e2e rate", current: true });
      expect(changed.at(-2)).toMatchObject({ id: was.id, rate_bps: was.rate_bps, current: false });
      expect(
        (
          await sql(
            "select count(*)::int as n from public.audit_logs where action = 'tax.rate_changed' and entity_id = $1",
            [changed.at(-1)!.id],
          )
        ).rows[0].n,
      ).toBe(1);

      // And back again.
      await row.getByRole("button", { name: "Edit Prepared food" }).click();
      await dialog.getByLabel("Rate (%)").fill(percent(was.rate_bps));
      await dialog.getByRole("checkbox", { name: "Confirmed by accountant" }).setChecked(was.is_confirmed);
      await dialog.getByLabel("Note").fill(was.note ?? "");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await expect(row).toContainText(`${percent(was.rate_bps)}%`);
      await expect(row.getByText(was.is_confirmed ? "Confirmed" : "Not confirmed", { exact: true })).toBeVisible();
      expect((await rates()).rows.at(-1)).toMatchObject({
        rate_bps: was.rate_bps,
        is_confirmed: was.is_confirmed,
        note: was.note,
        current: true,
      });

      // The admin adds a category with its rate, renames it, and deletes it (0087, ADR-098).
      await card.getByRole("button", { name: "Add category" }).click();
      const add = admin.getByRole("dialog", { name: "Add tax category" });
      await add.getByLabel("Name").fill("e2e Soft drinks");
      await add.getByLabel("Rate (%)").fill("8.25");
      await add.getByRole("button", { name: "Add category" }).click();
      await expect(add).toBeHidden();
      const added = card.getByRole("listitem").filter({ hasText: "e2e Soft drinks" });
      await expect(added).toContainText("8.25%");
      await expect(added).toContainText("0 products");
      await added.getByRole("button", { name: "Edit e2e Soft drinks" }).click();
      const edit = admin.getByRole("dialog", { name: "Sales tax: e2e Soft drinks" });
      await edit.getByLabel("Name").fill("e2e Candy and soda");
      await edit.getByRole("button", { name: "Save" }).click();
      await expect(edit).toBeHidden();
      const renamed = card.getByRole("listitem").filter({ hasText: "e2e Candy and soda" });
      await expect(renamed).toBeVisible();
      await renamed.getByRole("button", { name: "Edit e2e Candy and soda" }).click();
      await admin
        .getByRole("dialog", { name: "Sales tax: e2e Candy and soda" })
        .getByRole("button", { name: "Delete" })
        .click();
      const remove = admin.getByRole("dialog", { name: "Delete e2e Candy and soda?" });
      await remove.getByRole("button", { name: "Delete category" }).click();
      await expect(remove).toBeHidden();
      await expect(card.getByRole("listitem").filter({ hasText: "e2e Candy and soda" })).toHaveCount(0);
      expect(
        (
          await sql(
            "select archived_at is not null as gone from public.tax_categories where name = 'e2e Candy and soda'",
          )
        ).rows,
      ).toEqual([{ gone: true }]);
    });
  } finally {
    // The categories this run added go (no order or product ever used them).
    await sql(
      `with c as (select id from public.tax_categories where name like 'e2e %')
       , r as (delete from public.tax_rates where tax_category_id in (select id from c))
       delete from public.tax_categories where id in (select id from c)`,
    );
    // The local database gets its rows back as they were (the history rows this run made go).
    await sql(
      `delete from public.tax_rates tr using public.tax_categories tc
       where tc.id = tr.tax_category_id and tc.code = 'prepared_food'
         and tr.location_id = (select location_id from public.division_locations where id = $1)
         and not (tr.id = any($2::uuid[]))`,
      [OUTLET, before.map((r) => r.id)],
    );
    for (const r of before)
      await sql(
        "update public.tax_rates set rate_bps = $2, effective = $3::tstzrange, is_confirmed = $4, note = $5 where id = $1",
        [r.id, r.rate_bps, r.effective, r.is_confirmed, r.note],
      );
  }
});
