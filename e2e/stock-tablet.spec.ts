import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DEV_PASSWORD, resetThrottling, sql } from "./auth-helpers";
import { origin } from "./env";
import { receiveItems, removeDeliveries } from "./receive-helpers";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";
import { id, revokeDevices } from "./till-helpers";

/**
 * The stock tablet (ADR-156): paired from Admin → Devices, opened with a name and a PIN, to
 * receive items, count stock and check a room. The spec owns an admin (e2e-tablet) and a Store
 * employee (e2e-shelves), whose PINs it removes again; it counts two Store items and puts their
 * stock back.
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-tablet",
  authId: "00000000-0000-4000-8000-0000000dda07",
  staffId: "00000000-0000-4000-8000-0000000ddb07",
  displayName: "Tablet Admin",
};
const EMPLOYEE = {
  username: "e2e-shelves",
  authId: "00000000-0000-4000-8000-0000000dda08",
  staffId: "00000000-0000-4000-8000-0000000ddb08",
  displayName: "Shelf Tester",
};
const STORE = id("a0c2");
const stamp = Date.now().toString(36);
const NAME = `Tablet ${stamp}`;
const SUPPLIER = `Tablet supplies ${stamp}`;
const shots = process.env.MAKOLA_SHOTS;
const PIN = "4826";

let admin: Page;
let tabletContext: BrowserContext;
let tablet: Page;
let items: { variant: string; place: string; name: string; onHand: number }[] = [];

const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const onHand = async (n: number) =>
  Number(
    (
      await sql("select on_hand from public.inventory_levels where inventory_location_id = $1 and variant_id = $2", [
        items[n]!.place,
        items[n]!.variant,
      ])
    ).rows[0].on_hand,
  );
const lock = () => tablet.getByRole("dialog");
const typePin = async (pin: string) => {
  for (const digit of pin) await lock().getByRole("button", { name: digit, exact: true }).click();
};
const enter = async (name: string, pin = PIN) => {
  await lock().getByRole("button", { name, exact: true }).click();
  await typePin(pin);
  await expect(tablet.getByRole("dialog")).toHaveCount(0);
};
/** Counts an item from the list: its name, its number on the pad, Save. */
const count = async (n: number, value: string) => {
  await tablet.getByRole("searchbox", { name: "Search items" }).fill(items[n]!.name);
  await tablet
    .getByRole("region", { name: "Items" })
    // By its whole name, and what was counted before: other products' names may hold this one.
    .getByRole("button", { name: new RegExp(`^${items[n]!.name}\\s*\\d*$`) })
    .click();
  const pad = tablet.getByRole("region", { name: "How many" });
  await expect(pad).toContainText(items[n]!.name);
  for (const key of value) await pad.getByRole("button", { name: key, exact: true }).click();
  await pad.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pad.getByRole("status", { name: "Last count" })).toContainText(items[n]!.name);
};
const setApproval = (needed: boolean) =>
  sql("update public.locations set stock_counts_need_approval = $2 where id = $1", [id("1"), needed]);
const clearPeople = async () => {
  const mine = [[ADMIN.staffId, EMPLOYEE.staffId]];
  await sql("delete from private.tablet_sessions where staff_member_id = any($1)", mine);
  await sql("delete from private.staff_pin_tries where staff_member_id = any($1)", mine);
  await sql("delete from private.staff_pins where staff_member_id = any($1)", mine);
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  await ensureSpecAdmin(EMPLOYEE);
  // The employee is Store staff, no more.
  await sql("delete from public.staff_role_assignments where staff_member_id = $1", [EMPLOYEE.staffId]);
  await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id, location_id, division_id)
     select $1, r.id, dl.location_id, dl.division_id from public.roles r, public.division_locations dl
     where r.key = 'division_staff' and dl.id = $2`,
    [EMPLOYEE.staffId, STORE],
  );
  await clearPeople();
  await sql("update public.stock_counts set state = 'given_up', finished_at = now() where state = 'open'");
  await setApproval(true);
  items = (
    await sql(
      `select l.variant_id::text as variant, l.inventory_location_id::text as place, p.name, l.on_hand::float as "onHand"
       from public.inventory_levels l
       join public.inventory_locations il on il.id = l.inventory_location_id and il.division_location_id = $1
       join public.product_variants v on v.id = l.variant_id
       join public.products p on p.id = v.product_id
       join public.division_offerings o on o.product_id = p.id and o.inventory_mode <> 'untracked'
       join public.division_locations dl on dl.id = $1 and dl.division_id = o.division_id
       where o.status <> 'archived' and l.on_hand > 0
       order by p.name limit 2`,
      [STORE],
    )
  ).rows;
  expect(items).toHaveLength(2);
  admin = await browser.newPage();
  await signInSpecAdmin(admin, ADMIN, "/devices");
  tabletContext = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  tablet = await tabletContext.newPage();
});

test.afterAll(async () => {
  await setApproval(true);
  await sql(
    `with mine as (select id from public.stock_counts where started_by = any($1) and state in ('open', 'waiting'))
     update public.stock_counts set state = 'given_up', finished_at = coalesce(finished_at, now()) where id in (select id from mine)`,
    [[ADMIN.staffId, EMPLOYEE.staffId]],
  );
  await removeDeliveries(SUPPLIER, "remove");
  for (const item of items) {
    // The counts' movements go with the stock they changed; history is otherwise immutable.
    await sql(`set local session_replication_role = replica;
      delete from public.inventory_movements where variant_id = '${item.variant}' and inventory_location_id = '${item.place}'
        and actor_id in ('${ADMIN.authId}', '${EMPLOYEE.authId}');
      update public.inventory_levels set on_hand = ${item.onHand}
      where variant_id = '${item.variant}' and inventory_location_id = '${item.place}';`);
  }
  await sql(
    "update public.asset_checks set state = 'given_up', finished_at = now() where state = 'open' and started_by = $1",
    [ADMIN.staffId],
  );
  await clearPeople();
  await revokeDevices(stamp);
  await tabletContext?.close();
  await admin?.close();
});

test("Admin adds a stock tablet, and the tablet pairs with its code", async () => {
  await admin.getByRole("button", { name: "Add device" }).click();
  await admin.getByRole("menuitem", { name: "Stock tablet" }).click();
  await admin.getByLabel("Tablet name").fill(NAME);
  await shot(admin, "tablet-add");
  await admin.getByRole("button", { name: "Add tablet and get code" }).click();
  const dialog = admin.getByRole("dialog", { name: "Pairing code" });
  await expect(dialog).toContainText("/tablet/pair");
  const code = (await dialog.getByLabel(/^Code /).textContent())!.trim();
  await shot(admin, "tablet-code");
  await dialog.getByRole("button", { name: "Done" }).click();

  await tablet.goto(`${origin("admin")}/tablet`);
  await expect(tablet).toHaveURL(`${origin("admin")}/tablet/pair`);
  await shot(tablet, "tablet-pair");
  await tablet.getByLabel("Pairing code").fill(code);
  await tablet.getByRole("button", { name: "Pair tablet" }).click();
  await expect(tablet).toHaveURL(`${origin("admin")}/tablet`);
  await expect(tablet.getByRole("heading", { name: "Who is it?" })).toBeVisible();
  await shot(tablet, "tablet-names");
});

test("an employee sets a PIN with their password, and sees only their own tasks", async () => {
  await lock().getByRole("button", { name: EMPLOYEE.displayName, exact: true }).click();
  await lock().getByLabel("Your Makola password").fill("not-the-password");
  await lock().getByLabel("New 4-digit PIN").fill("1111");
  await lock().getByRole("button", { name: "Save PIN" }).click();
  await expect(lock()).toContainText("That password is not right.");
  await shot(tablet, "tablet-new-pin");
  await lock().getByLabel("Your Makola password").fill(DEV_PASSWORD);
  await lock().getByRole("button", { name: "Save PIN" }).click();
  await expect(lock()).toContainText("too easy to guess");
  await lock().getByLabel("New 4-digit PIN").fill(PIN);
  await lock().getByRole("button", { name: "Save PIN" }).click();
  await expect(tablet.getByRole("button", { name: "Receive items" })).toBeVisible();
  await expect(tablet.getByRole("button", { name: /^Count stock/ })).toBeVisible();
  await expect(tablet.getByRole("button", { name: /Kitchen/ })).toHaveCount(0);
  await shot(tablet, "tablet-home");
  // The tablet's cookies open nothing else on this host.
  await expect((await tabletContext.request.get(`${origin("admin")}/stock`)).url()).toContain("/sign-in");
});

test("items are counted without the expected number, and the lock keeps the work", async () => {
  await tablet.getByRole("button", { name: /^Count stock/ }).click();
  await expect(tablet.getByRole("heading", { name: "Count stock" })).toBeVisible();
  await shot(tablet, "tablet-count");
  await count(0, String(items[0]!.onHand + 3));
  await count(1, "0");
  await tablet.getByRole("searchbox", { name: "Search items" }).fill("");
  await tablet
    .getByRole("radiogroup", { name: "Show" })
    .getByRole("radio", { name: /Counted 2/ })
    .click();
  await shot(tablet, "tablet-counted");

  await tablet.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(tablet.getByRole("heading", { name: EMPLOYEE.displayName })).toBeVisible();
  await typePin("9999");
  await expect(lock().getByRole("alert")).toHaveText("Wrong PIN");
  await shot(tablet, "tablet-pin");
  await tablet.keyboard.type(PIN, { delay: 40 });
  await expect(tablet.getByRole("dialog")).toHaveCount(0);
  await expect(tablet.getByRole("heading", { name: "Count stock" })).toBeVisible();
  expect(await onHand(0)).toBe(items[0]!.onHand);

  await tablet.setViewportSize({ width: 820, height: 1180 });
  await shot(tablet, "tablet-count-portrait");
  await tablet.setViewportSize({ width: 1180, height: 820 });

  await tablet.getByRole("button", { name: "Finish count" }).click();
  const confirm = tablet.getByRole("dialog", { name: "Finish this count?" });
  await expect(confirm).toContainText("2 counted.");
  await shot(tablet, "tablet-finish");
  await confirm.getByRole("button", { name: "Finish count" }).click();
  await expect(tablet.getByText("Count sent. A manager checks it.")).toBeVisible();
  expect(await onHand(0)).toBe(items[0]!.onHand);
});

test("a manager sees what differs, and approves it into the stock", async () => {
  await admin.goto(`${origin("admin")}/stock`);
  await admin.getByRole("button", { name: /^Counts/ }).click();
  const panel = admin.getByRole("dialog", { name: "Stock counts" });
  await shot(admin, "stock-counts");
  await panel
    .getByRole("region", { name: "To check" })
    .getByRole("button")
    .filter({ hasText: EMPLOYEE.displayName })
    .first()
    .click();
  const count = admin.getByRole("dialog", { name: "Stock count" });
  await expect(count.getByRole("row").filter({ hasText: items[0]!.name }).first()).toContainText("+3");
  await shot(admin, "stock-count");
  await count.getByRole("button", { name: "Approve count" }).click();
  await expect(admin.getByText("Count approved. The stock is up to date.")).toBeVisible();
  expect(await onHand(0)).toBe(items[0]!.onHand + 3);
  expect(await onHand(1)).toBe(0);
});

test("with approval off, a finished count is the stock at once", async () => {
  await admin.goto(`${origin("admin")}/platform`);
  await admin.getByRole("switch", { name: "A manager approves each count" }).click();
  await admin.getByRole("button", { name: "Save changes" }).click();
  await expect(admin.getByText("Settings saved.")).toBeVisible();
  await shot(admin, "tablet-settings");

  await tablet.getByRole("button", { name: /^Count stock/ }).click();
  await count(0, "7");
  await tablet.getByRole("button", { name: "Finish count" }).click();
  await tablet
    .getByRole("dialog", { name: "Finish this count?" })
    .getByRole("button", { name: "Finish count" })
    .click();
  await expect(tablet.getByText("Count saved. The stock is up to date.")).toBeVisible();
  expect(await onHand(0)).toBe(7);
});

test("a delivery is taken in under the employee's name", async () => {
  if (shots) {
    await tablet.getByRole("button", { name: "Receive items" }).click();
    await tablet.waitForTimeout(600);
    await shot(tablet, "tablet-receive");
    await tablet.getByRole("button", { name: "Close" }).click();
  }
  await receiveItems(tablet, { supplier: SUPPLIER, items: [{ name: items[0]!.name, quantity: "5" }] });
  expect(await onHand(0)).toBe(12);
  const { rows } = await sql(
    `select m.actor_id from public.inventory_movements m join public.suppliers s on s.id = m.supplier_id where s.name = $1`,
    [SUPPLIER],
  );
  expect(rows[0].actor_id).toBe(EMPLOYEE.authId);
});

test("another person starts afresh, with their own tasks", async () => {
  await tablet.getByRole("button", { name: "Lock", exact: true }).click();
  await lock().getByRole("button", { name: "Another person" }).click();
  await lock().getByRole("button", { name: ADMIN.displayName, exact: true }).click();
  await lock().getByLabel("Your Makola password").fill(DEV_PASSWORD);
  await lock().getByLabel("New 4-digit PIN").fill("7395");
  await lock().getByRole("button", { name: "Save PIN" }).click();
  await expect(tablet.getByRole("button", { name: /^Count Kitchen stock/ })).toBeVisible();
  await shot(tablet, "tablet-home-admin");
  await tablet.getByRole("button", { name: /^Room checks/ }).click();
  await expect(tablet.getByRole("heading", { name: "Room checks" })).toBeVisible();
  await shot(tablet, "tablet-rooms");
  // A room opens in the tablet, with no way into Admin, and the check waits for whoever goes on with it.
  const room = tablet.getByRole("list").getByRole("button").first();
  await room.click();
  await expect(tablet.getByRole("button", { name: "Finish check" })).toBeVisible();
  await expect(tablet.getByRole("main").getByRole("link")).toHaveCount(0);
  await shot(tablet, "tablet-room");
  await tablet.getByRole("button", { name: "Room checks" }).click();
  await tablet.getByRole("button", { name: "Tasks" }).click();
  await tablet.getByRole("button", { name: "Lock", exact: true }).click();
  await lock().getByRole("button", { name: "Another person" }).click();
  await enter(EMPLOYEE.displayName);
  await expect(tablet.getByRole("button", { name: /^Count stock/ })).toBeVisible();
});

test("a revoked tablet stops at once", async () => {
  await revokeDevices(stamp);
  await tablet.getByRole("button", { name: /^Count stock/ }).click();
  await expect(tablet.getByRole("heading", { name: "This tablet was disconnected" })).toBeVisible();
  await tablet.getByRole("button", { name: "Pair again" }).click();
  await expect(tablet).toHaveURL(`${origin("admin")}/tablet/pair`);
});
