import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Admin → Devices (ADR-091): one page for every device. The Kitchen manager (`kmanager`)
 * sees and manages the Kitchen displays only; with `devices.manage`, given here for the
 * run, the same person also sees the tills and the type filter. Pairing a real screen is
 * covered by kds.spec.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
const REASON = `e2e devices ${stamp}`;
const till = `Till dev ${stamp}`;
const screen = `Screen dev ${stamp}`;
const KMANAGER = "(select id from public.staff_members where username = 'kmanager')";
const devicesUrl = `${origin("admin")}/devices`;
let page: Page;

const row = (name: string) => page.getByRole("table", { name: "Devices" }).getByRole("row").filter({ hasText: name });
/** Each detail has a column of its own. */
const shows = async (name: string, details: Record<string, string>) => {
  await expect(row(name)).toBeVisible();
  const heads = await page.getByRole("table", { name: "Devices" }).getByRole("columnheader").allTextContents();
  for (const [column, text] of Object.entries(details)) {
    await expect(row(name).getByRole("cell").nth(heads.indexOf(column))).toHaveText(text);
  }
};

async function forgetAuthenticator() {
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await forgetAuthenticator();
  await sql(
    `insert into public.devices (kind, location_id, name, capabilities)
     select 'pos_terminal', location_id, $1, '{pos.station}'
     from public.division_locations dl join public.divisions d on d.id = dl.division_id where d.code = 'kitchen' limit 1`,
    [till],
  );
  page = await browser.newPage();
  // The old address of Kitchen displays still arrives.
  await signInStaff(page, "admin", "kmanager", "/kitchen/displays");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(devicesUrl);
});

test.afterAll(async () => {
  await page?.close();
  await sql("delete from public.staff_permission_grants where reason = $1", [REASON]);
  await sql("delete from public.kds_screens where name = $1", [screen]);
  await sql("delete from public.devices where name = any($1)", [[till, screen, `${till} b`, `${till} c`]]);
  await forgetAuthenticator();
});

test("a Kitchen manager sees the Kitchen displays and no tills", async () => {
  const link = page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Devices" });
  await expect(link).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Devices", exact: true })).toBeVisible();
  await expect(row(till)).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Type of device" })).toHaveCount(0);
  // The shop server (ADR-133) is for those who manage every device.
  await expect(page.getByRole("region", { name: "Shop server" })).toHaveCount(0);

  await page.getByRole("button", { name: "Add display" }).click();
  const add = page.getByRole("complementary", { name: "Add a display" });
  await add.getByLabel("Display name").fill(screen);
  await add.getByRole("button", { name: "Add display and get code" }).click();
  const code = page.getByRole("dialog", { name: "Pairing code" });
  await expect(code).toContainText(`${origin("admin")}/kds/pair`);
  await code.getByRole("button", { name: "Done" }).click();
  await shows(screen, {
    Type: "Kitchen display",
    Mode: "Interactive",
    Kiosk: "Off",
    Status: "Waiting for code",
    "Last seen": "—",
  });
});

test("with every device to manage: tills and displays in one list, with a filter", async () => {
  await sql(
    `insert into public.staff_permission_grants (staff_member_id, permission_key, location_id, reason, expires_at)
     select ${KMANAGER}, 'devices.manage', location_id, $1, now() + interval '15 minutes'
     from public.devices where name = $2`,
    [REASON, till],
  );
  await page.goto(`${origin("admin")}/location`);
  await expect(page).toHaveURL(devicesUrl);
  await shows(till, { Type: "POS till", Mode: "Order", Kiosk: "—" });
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/devices-list.png` });
  await expect(row(screen)).toBeVisible();
  // The location has no shop server yet (ADR-133). Only the platform admin sets one up (owner
  // decision D-5, ADR-145); that, and the refusal, are covered by pgTAP 73 and 83.
  const server = page.getByRole("region", { name: "Shop server" });
  await expect(server).toContainText("Not set up");
  await expect(server).toContainText("The admin sets it up");
  await expect(server.getByRole("button", { name: "Set up shop server" })).toHaveCount(0);

  const filter = page.getByRole("radiogroup", { name: "Type of device" });
  const place = await filter.boundingBox();
  await filter.getByRole("radio", { name: "Tills" }).click();
  await expect(row(till)).toBeVisible();
  await expect(row(screen)).toHaveCount(0);
  await filter.getByRole("radio", { name: "Displays" }).click();
  await expect(row(till)).toHaveCount(0);
  await expect(row(screen)).toBeVisible();
  await filter.getByRole("radio", { name: /Printers/ }).click();
  await expect(page.getByText("Printers are coming soon")).toBeVisible();
  // Choosing a type moves nothing.
  expect(await filter.boundingBox()).toEqual(place);
  await filter.getByRole("radio", { name: "All" }).click();
});

test("a till is renamed, given a code and deleted from the panel", async () => {
  await page.getByRole("button", { name: `Manage ${till}` }).click();
  const panel = page.getByRole("complementary", { name: till });
  await expect(panel.getByRole("switch")).toHaveCount(0);
  await panel.getByLabel("Till name").fill(`${till} b`);
  // The side it opens on (ADR-097): Order until someone chooses Checkout.
  const opensOn = panel.getByRole("radiogroup", { name: "Opens on" });
  await expect(opensOn.getByRole("radio", { name: "Order" })).toBeChecked();
  await opensOn.getByRole("radio", { name: "Checkout" }).click();
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/admin-till.png` });
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(row(`${till} b`)).toBeVisible();
  await shows(`${till} b`, { Type: "POS till", Mode: "Checkout" });
  expect((await sql("select opens_on from public.devices where name = $1", [`${till} b`])).rows).toEqual([
    { opens_on: "checkout" },
  ]);

  await page.getByRole("button", { name: `Actions for ${till} b` }).click();
  await page.getByRole("menuitem", { name: "Get a code" }).click();
  const code = page.getByRole("dialog", { name: "Pairing code" });
  await expect(code).toContainText(`${till} b`);
  await expect(code).toContainText(`${origin("pos")}/pair`);
  await code.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: `Manage ${till} b` }).click();
  await page
    .getByRole("complementary", { name: `${till} b` })
    .getByRole("button", { name: "Delete" })
    .click();
  await page
    .getByRole("dialog", { name: `Delete ${till} b?` })
    .getByRole("button", { name: "Delete till" })
    .click();
  await expect(row(`${till} b`)).toHaveCount(0);

  // A new till can start on Checkout from the first day.
  await page.getByRole("button", { name: "Add device" }).click();
  await page.getByRole("menuitem", { name: "POS till" }).click();
  const add = page.getByRole("complementary", { name: "Add a POS till" });
  await add.getByLabel("Till name").fill(`${till} c`);
  await expect(add.getByRole("radio", { name: "Order" })).toBeChecked();
  await add.getByRole("radio", { name: "Checkout" }).click();
  await add.getByRole("button", { name: "Add till and get code" }).click();
  await page.getByRole("dialog", { name: "Pairing code" }).getByRole("button", { name: "Done" }).click();
  await expect(row(`${till} c`)).toBeVisible();
  await shows(`${till} c`, { Mode: "Checkout" });
});
