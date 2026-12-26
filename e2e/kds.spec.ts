import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { cancelOpenOrders } from "./order-helpers";

/**
 * Devices and the Kitchen Display System (M2.6; ADR-027, ADR-028, ADR-038;
 * LOCAL_HARDWARE §5 and §7). The location manager (`gmanager`, MFA) adds Kitchen
 * displays in Admin → Devices; screens pair with the one-time code and show the
 * Kitchen's orders. Orders are placed as a guest through api.place_order and then
 * released, so the spec works at any hour.
 */

test.describe.configure({ mode: "serial" });

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;
const stamp = Date.now().toString(36);
let manager: Page;
let screenA: { context: BrowserContext; page: Page };
let screenB: { context: BrowserContext; page: Page };

/** A guest order released to the Kitchen now; returns the Kitchen group id and the display number. */
async function releasedOrder(
  name: string,
  withStore: boolean,
): Promise<{ group: string; number: string; name: string }> {
  await sql(
    `select api.place_order(jsonb_build_object(
       'channel', 'online', 'origin_app', 'kitchen', 'location_id', $1::uuid,
       'customer', jsonb_build_object('name', $2::text, 'email', 'kds@example.test', 'phone', '+17135550199'),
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
    `update public.fulfillment_groups g
     set status = 'pending', hold_reason = null, released_at = now(), version = g.version + 1
     from public.orders o
     where o.id = g.order_id and o.contact_name = $1 and g.division_id = $2
     returning g.id, o.display_number`,
    [name, id("d1")],
  );
  await sql("select private.signal_group($1)", [rows[0].id]);
  return { group: rows[0].id, number: rows[0].display_number, name };
}

/** Adds a Kitchen display in Admin → Devices and returns its pairing code. */
async function addDisplay(name: string): Promise<string> {
  await manager.goto(`${origin("admin")}/devices`);
  await manager.getByRole("button", { name: "Add device" }).click();
  await manager.getByRole("menuitem", { name: "Kitchen display" }).click();
  const add = manager.getByRole("complementary", { name: "Add a display" });
  await add.getByLabel("Display name").fill(name);
  await add.getByRole("button", { name: "Add display and get code" }).click();
  const code = manager.getByRole("dialog", { name: "Pairing code" });
  const text = (await code.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/).textContent())!.trim();
  await code.getByRole("button", { name: "Done" }).click();
  return text;
}

async function pairScreen(browser: Browser, code: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin("admin")}/kds`);
  await expect(page).toHaveURL(`${origin("admin")}/kds/pair`);
  await page.getByLabel("Pairing code").fill(code);
  await page.getByRole("button", { name: "Pair screen" }).click();
  await expect(page).toHaveURL(`${origin("admin")}/kds`);
  await page.getByRole("button", { name: "Tap to start" }).click();
  return { context, page };
}

/** Display numbers restart daily, so a ticket is found by its number and customer ("Mixed K."). */
const ticket = (page: Page, number: string, name: string) => {
  const [first, last] = name.split(" ");
  return page.getByRole("article", { name: `Order ${number}, ${first} ${last![0]!.toUpperCase()}.` });
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  // Earlier runs' screens are out of the way; gmanager enrols a fresh authenticator.
  await sql("update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked'");
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'gmanager')",
  );
  manager = await browser.newPage();
  await signInStaff(manager, "admin", "gmanager", "/devices");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/devices`);
  await expect(manager.getByRole("heading", { name: "Devices", exact: true })).toBeVisible();
});

test.afterAll(async () => {
  await screenA?.context.close();
  await screenB?.context.close();
  await manager?.close();
  // The run's open orders are cancelled the staff's way: stock comes back, the Dashboard's figures do not climb.
  await cancelOpenOrders("o.contact_email = 'kds@example.test' and o.contact_name like '% ' || $1", [stamp]);
});

test("a manager adds a Kitchen display and the screen pairs with its code", async ({ browser }) => {
  const code = await addDisplay(`Pass ${stamp}`);
  screenA = await pairScreen(browser, code);
  await expect(screenA.page.getByRole("heading", { name: `Makola Kitchen · Pass ${stamp}` })).toBeVisible();
  const cookie = (await screenA.context.cookies(`${origin("admin")}/kds`)).find((c) => c.name === "mk-device");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.path).toBe("/kds");
  expect(cookie?.sameSite).toBe("Strict");
  // The list shows it online; the code cannot be used twice.
  await manager.reload();
  await expect(manager.getByRole("row").filter({ hasText: `Pass ${stamp}` })).toContainText("Online");
  const other = await browser.newPage();
  await other.goto(`${origin("admin")}/kds/pair`);
  await other.getByLabel("Pairing code").fill(code);
  await other.getByRole("button", { name: "Pair screen" }).click();
  await expect(other.locator("#kds-code-error")).toContainText("not valid");
  await other.close();
});

test("a mixed order shows only its Kitchen items, with a note for the other division", async () => {
  const { number, name } = await releasedOrder(`Mixed ${stamp}`, true);
  const card = ticket(screenA.page, number, name);
  await expect(card).toBeVisible({ timeout: 20_000 });
  // Kitchen names on the screen (SOBOLO), not the menu name.
  await expect(card).toContainText(/SOBOLO\s*2/);
  await expect(card).not.toContainText("Tom Brown");
  await expect(card).toContainText("Store part: 1 item");
  await expect(card).toContainText("Mixed");
  await expect(card).not.toContainText("5550199");
  await expect(card).not.toContainText("Unpaid");
});

test("a storm of 100 duplicate signals produces no duplicate ticket", async () => {
  const { number, name } = await releasedOrder(`Storm ${stamp}`, false);
  await expect(ticket(screenA.page, number, name)).toBeVisible({ timeout: 20_000 });
  const { rows } = await sql("select signal_topic from public.devices where name = $1 and status = 'active'", [
    `Pass ${stamp}`,
  ]);
  await sql(
    `select realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || $1, false)
     from generate_series(1, 100)`,
    [rows[0].signal_topic],
  );
  await screenA.page.waitForTimeout(3_000);
  await expect(ticket(screenA.page, number, name)).toHaveCount(1);
});

test("two screens on one order: the first move wins, the other sees Already updated", async ({ browser }) => {
  screenB = await pairScreen(browser, await addDisplay(`Grill ${stamp}`));
  const { group, number, name } = await releasedOrder(`Race ${stamp}`, false);
  await expect(ticket(screenA.page, number, name)).toBeVisible({ timeout: 20_000 });
  await expect(ticket(screenB.page, number, name)).toBeVisible({ timeout: 20_000 });
  // Screen B still shows the version it loaded when another change lands first.
  await sql("update public.fulfillment_groups set version = version + 1 where id = $1", [group]);
  await ticket(screenB.page, number, name).getByRole("button", { name: "Accept" }).click();
  await expect(ticket(screenB.page, number, name).getByRole("alert")).toHaveText("Already updated by another screen.");
  // Screen A reloads on a slow line. A tap waits for the scripts, so it is never lost.
  await screenA.page.route(/\.js(\?|$)/, async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  await screenA.page.reload({ waitUntil: "commit" });
  const start = screenA.page.getByRole("button", { name: "Tap to start" });
  await expect(start).toBeDisabled();
  await start.click();
  await expect(start).toBeHidden();
  await screenA.page.unrouteAll({ behavior: "wait" });
  // After the refetch, screen A accepts with the current version.
  // One button per card (ADR-103): the order is a drink with nothing to cook, so its next step is Ready.
  await ticket(screenA.page, number, name).getByRole("button", { name: "Accept" }).click();
  await expect(ticket(screenA.page, number, name).getByRole("button", { name: "Ready" })).toBeVisible();
  await expect(ticket(screenA.page, number, name).getByRole("button")).toHaveCount(1);
  await expect(ticket(screenB.page, number, name).getByRole("button", { name: "Ready" })).toBeVisible({
    timeout: 20_000,
  });
  const { rows } = await sql(
    "select actor_kind from public.order_events where fulfillment_group_id = $1 and to_status = 'accepted'",
    [group],
  );
  expect(rows.map((r) => r.actor_kind)).toEqual(["device"]);
});

test("offline: actions are disabled; on reconnect the screen catches up without a reload", async () => {
  await screenA.context.setOffline(true);
  await expect(screenA.page.getByRole("alert").filter({ hasText: "No connection" })).toBeVisible();
  const { number, name } = await releasedOrder(`Gap ${stamp}`, false);
  await screenA.context.setOffline(false);
  await expect(ticket(screenA.page, number, name)).toBeVisible({ timeout: 35_000 });
  await expect(screenA.page.getByRole("alert").filter({ hasText: "No connection" })).toHaveCount(0);
  await expect(screenA.page.getByRole("status").filter({ hasText: "arrived while offline" })).toBeVisible();
});

test("a revoked screen is told at once and cannot act", async () => {
  await manager.goto(`${origin("admin")}/devices`);
  // Revoke from the display's panel: one quiet row that opens into the reason.
  await manager.getByRole("button", { name: `Manage Grill ${stamp}` }).click();
  const panel = manager.getByRole("complementary", { name: `Grill ${stamp}` });
  await panel.getByRole("button", { name: "Revoke access" }).click();
  await panel.getByLabel("Reason for revoking").fill("Screen replaced");
  await panel.getByRole("button", { name: "Revoke", exact: true }).click();
  await manager
    .getByRole("dialog", { name: `Revoke Grill ${stamp}?` })
    .getByRole("button", { name: "Revoke" })
    .click();
  // It leaves the live list and is listed under Revoked devices (ADR-063).
  await expect(manager.getByRole("button", { name: `Actions for Grill ${stamp}` })).toHaveCount(0);
  await manager.getByRole("button", { name: /^Revoked devices/ }).click();
  await expect(manager.getByRole("listitem").filter({ hasText: `Grill ${stamp}` })).toContainText("Screen replaced");
  await expect(
    screenB.page.getByRole("heading", { name: "This screen has been disconnected by a manager" }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await screenB.page.reload();
  await expect(
    screenB.page.getByRole("heading", { name: "This screen has been disconnected by a manager" }),
  ).toBeVisible();
});

test("a pairing code locks after five wrong tries", async ({ browser }) => {
  const code = (await addDisplay(`Locked ${stamp}`)).replace("-", "");
  const page = await browser.newPage();
  await page.goto(`${origin("admin")}/kds/pair`);
  const wrong = code.slice(0, 4) + (code.slice(4) === "ZZZZ" ? "YYYY" : "ZZZZ");
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Pairing code").fill(wrong);
    await page.getByRole("button", { name: "Pair screen" }).click();
    // The message does not change between tries: wait until the database counted this one.
    await expect
      .poll(
        async () =>
          (await sql("select attempts from private.device_pairing_codes where code_prefix = $1", [code.slice(0, 4)]))
            .rows[0]?.attempts,
      )
      .toBe(i + 1);
  }
  await expect(page.locator("#kds-code-error")).toContainText(/too many wrong tries/i);
  await page.getByLabel("Pairing code").fill(code);
  await page.getByRole("button", { name: "Pair screen" }).click();
  await expect(page.locator("#kds-code-error")).toContainText(/too many wrong tries/i);
  await expect(page).toHaveURL(`${origin("admin")}/kds/pair`);
  await page.close();
});

test("Admin only sets screens up: the old board address opens Devices, not a board", async ({ browser }) => {
  const response = await manager.goto(`${origin("admin")}/kitchen/kds`);
  expect(response?.status()).toBe(200);
  await expect(manager).toHaveURL(`${origin("admin")}/devices`);
  await expect(manager.getByRole("heading", { name: "Devices", exact: true })).toBeVisible();
  await expect(manager.getByRole("region", { name: "Pending orders" })).toHaveCount(0);

  // Kitchen staff have no board in Admin any more: the screen is a paired device.
  const kitchen = await browser.newPage();
  await signInStaff(kitchen, "admin", "kstaff");
  await expect(kitchen).not.toHaveURL(/sign-in/);
  expect((await kitchen.goto(`${origin("admin")}/devices`))?.status()).toBe(403);
  await kitchen.close();
});

test("Kitchen displays: add a display-only screen; kiosk; Orders hides a ready ticket from the screens", async ({
  browser,
}) => {
  await manager.goto(`${origin("admin")}/devices`);
  await manager.getByRole("button", { name: "Add device" }).click();
  await manager.getByRole("menuitem", { name: "Kitchen display" }).click();
  const add = manager.getByRole("complementary", { name: "Add a display" });
  await add.getByLabel("Display name").fill(`TV ${stamp}`);
  await add.getByRole("radio", { name: "Display only" }).click();
  await add.getByRole("button", { name: "Add display and get code" }).click();
  const codeDialog = manager.getByRole("dialog", { name: "Pairing code" });
  const code = (await codeDialog.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/).textContent())!.trim();
  await codeDialog.getByRole("button", { name: "Done" }).click();
  const listed = manager.getByRole("row").filter({ hasText: `TV ${stamp}` });
  await expect(listed.getByRole("cell", { name: "Display only" })).toBeVisible();

  // The screen shows the board (there is no List view since ADR-103) and has no buttons.
  const tv = await pairScreen(browser, code);
  const { group, number, name } = await releasedOrder(`Wall ${stamp}`, false);
  const [first, last] = name.split(" ");
  const card = tv.page.getByRole("article", { name: `Order ${number}, ${first} ${last![0]!.toUpperCase()}.` });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card.getByRole("button")).toHaveCount(0);

  // Kiosk mode reaches the screen.
  await manager.getByRole("button", { name: `Manage TV ${stamp}` }).click();
  const manage = manager.getByRole("complementary", { name: `TV ${stamp}` });
  await manage.getByRole("switch", { name: /Kiosk mode/ }).click();
  await expect(manage.getByRole("switch", { name: /Kiosk mode/ })).toBeChecked();
  await manage.getByRole("button", { name: "Save changes" }).click();
  await expect(manage).toBeHidden();
  await expect(listed.getByRole("cell", { name: "On", exact: true })).toBeVisible();

  // Ready and never served: hidden from the screens, then restored. The order is unchanged.
  await sql(
    "update public.fulfillment_groups set status = 'ready', ready_at = now(), version = version + 1 where id = $1",
    [group],
  );
  await sql("select private.signal_group($1)", [group]);
  // Hiding moved from the displays page to the order's menu on Orders (ADR-063).
  await manager.goto(`${origin("admin")}/orders`);
  const ordered = manager.getByRole("row").filter({ hasText: name });
  await expect(async () => {
    await manager.getByRole("combobox", { name: "Status" }).selectOption("all");
    await manager.getByRole("combobox", { name: "Status" }).selectOption("ready");
    await expect(ordered).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await ordered.getByRole("button", { name: /^Actions for order/ }).click();
  await manager.getByRole("menuitem", { name: "Hide from kitchen screens" }).click();
  await expect(ordered).toContainText("Hidden from kitchen screens");
  await expect(card).toHaveCount(0, { timeout: 20_000 });
  const { rows } = await sql("select status from public.fulfillment_groups where id = $1", [group]);
  expect(rows[0].status).toBe("ready");
  await ordered.getByRole("button", { name: /^Actions for order/ }).click();
  await manager.getByRole("menuitem", { name: "Show on kitchen screens" }).click();
  await expect(ordered).not.toContainText("Hidden from kitchen screens");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await tv.context.close();
  await manager.goto(`${origin("admin")}/devices`);

  // Kitchen settings: gmanager is also the Kitchen's manager (settings.edit), so may change them.
  await manager.getByRole("button", { name: "Kitchen settings" }).click();
  await manager.getByLabel("Warning after (minutes)").fill("8");
  await manager.getByRole("button", { name: "Save settings" }).click();
  await expect(manager.getByText("Kitchen settings saved.")).toBeVisible();
  const saved = await sql("select kds_warning_minutes from public.division_locations where id = $1", [id("a0c1")]);
  expect(saved.rows[0].kds_warning_minutes).toBe(8);
  await sql("update public.division_locations set kds_warning_minutes = 10 where id = $1", [id("a0c1")]);

  // Missed-order alert (ADR-061): on, after 5 minutes, to the Kitchen manager (who has an email address).
  await manager.reload();
  await manager.getByRole("button", { name: "Kitchen settings" }).click();
  await manager.getByRole("switch", { name: /Email staff when an order is not accepted/ }).click();
  await expect(manager.getByRole("button", { name: "Save settings" })).toBeDisabled();
  await manager.getByLabel("Send after (minutes)").fill("5");
  await manager.getByRole("checkbox", { name: /Akosua Manager/ }).check();
  await manager.getByRole("button", { name: "Save settings" }).click();
  await expect(manager.getByText("Kitchen settings saved.")).toBeVisible();
  const alert = await sql(
    `select dl.kds_alert_minutes, string_agg(sm.username, ',') as who
       from public.division_locations dl
       join public.kitchen_alert_recipients r on r.division_location_id = dl.id
       join public.staff_members sm on sm.id = r.staff_member_id
      where dl.id = $1 group by dl.kds_alert_minutes`,
    [id("a0c1")],
  );
  await sql("update public.division_locations set kds_alert_minutes = null where id = $1", [id("a0c1")]);
  await sql("delete from public.kitchen_alert_recipients where division_location_id = $1", [id("a0c1")]);
  expect(alert.rows[0]).toEqual({ kds_alert_minutes: 5, who: "kmanager" });
});

test("a manager adds a POS till: no outlet, and its code pairs on the pos host", async () => {
  // The old address of the tills still arrives (ADR-091).
  await manager.goto(`${origin("admin")}/location`);
  await expect(manager).toHaveURL(`${origin("admin")}/devices`);
  await manager.getByRole("button", { name: "Add device" }).click();
  await manager.getByRole("menuitem", { name: "POS till" }).click();
  const panel = manager.getByRole("complementary", { name: "Add a POS till" });
  await expect(panel.getByLabel("Outlet")).toHaveCount(0);
  await panel.getByLabel("Till name").fill(`Till ${stamp}`);
  await panel.getByRole("button", { name: "Add till and get code" }).click();
  const code = manager.getByRole("dialog", { name: "Pairing code" });
  await expect(code).toContainText(`Till ${stamp}`);
  await expect(code).toContainText(`${origin("pos")}/pair`);
  await code.getByRole("button", { name: "Done" }).click();
  await expect(manager.getByRole("row").filter({ hasText: `Till ${stamp}` })).toContainText("POS till");
});
