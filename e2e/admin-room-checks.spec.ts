import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { origin } from "./env";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";

/**
 * Asset labels and room checks (ADR-108 A3, ADR-128). The spec owns an admin (e2e-checks), two
 * places (a room and a store beside it) and three assets: a fryer and four stools in the room,
 * a kettle in the store. Places and assets are never deleted, so each run puts them back where
 * they started and gives up any check of the room left open. The camera is a photo of the label
 * the labels page draws, played by Chromium as its camera, read by the WebAssembly reader
 * (Chromium on Windows and Linux has no QR reader of its own).
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-checks",
  authId: "00000000-0000-4000-8000-0000000dda03",
  staffId: "00000000-0000-4000-8000-0000000ddb03",
  displayName: "Checks Tester",
};
const LOCATION = "00000000-0000-4000-8000-000000000001";
const ROOM = { id: "00000000-0000-4000-8000-0000000dc3a1", name: "E2E check room" };
const STORE = { id: "00000000-0000-4000-8000-0000000dc3a2", name: "E2E check store" };
const FRYER = { id: "00000000-0000-4000-8000-0000000dc301", name: "E2E Check Fryer", quantity: 1, place: ROOM };
const STOOLS = { id: "00000000-0000-4000-8000-0000000dc302", name: "E2E Check Stools", quantity: 4, place: ROOM };
const KETTLE = { id: "00000000-0000-4000-8000-0000000dc303", name: "E2E Check Kettle", quantity: 1, place: STORE };
const ASSETS = [FRYER, STOOLS, KETTLE];

const shots = process.env.MAKOLA_SHOTS;
const admin = (path: string) => `${origin("admin")}${path}`;
const tags: Record<string, string> = {};
let page: Page;
let checkUrl = "";
let film = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  for (const place of [ROOM, STORE]) {
    await sql(
      `insert into public.places (id, location_id, name) values ($1, $2, $3)
       on conflict (id) do update set is_active = true`,
      [place.id, LOCATION, place.name],
    );
  }
  await sql(
    `update public.asset_checks set state = 'given_up', finished_at = now()
     where place_id = $1 and state = 'open'`,
    [ROOM.id],
  );
  for (const asset of ASSETS) {
    // Pieces split off by an earlier run's move are put away, so the room holds only these.
    await sql(
      `update public.assets set status = 'retired', retired_on = current_date, retired_how = 'scrapped',
         retired_reason = 'e2e split' where split_from = $1 and status <> 'retired'`,
      [asset.id],
    );
    const { rows } = await sql(
      `insert into public.assets (id, location_id, tag, name, category_id, quantity, place_id)
       values ($1, $2, private.next_asset_tag(), $3,
               (select id from public.asset_categories where is_active order by name limit 1), $4, $5)
       on conflict (id) do update set quantity = excluded.quantity, place_id = excluded.place_id,
         status = 'in_use', retired_on = null, retired_how = null, retired_reason = null,
         division_id = null, assigned_staff_id = null
       returning tag`,
      [asset.id, LOCATION, asset.name, asset.quantity, asset.place.id],
    );
    tags[asset.name] = rows[0].tag as string;
  }
  page = await browser.newPage();
  await signInSpecAdmin(page, ADMIN, "/assets/checks");
});

test.afterAll(async () => {
  await sql(
    `update public.asset_checks set state = 'given_up', finished_at = now()
     where place_id = $1 and state = 'open'`,
    [ROOM.id],
  );
  await page.close();
});

test("a label holds the asset's QR code, name, tag and business, and its link opens the asset", async () => {
  // From the list: the assets it shows, in a side panel.
  await page.goto(admin(`/assets?q=${encodeURIComponent(FRYER.name)}`));
  await page.getByRole("button", { name: "Print labels" }).click();
  const listed = page.getByRole("dialog", { name: "Print labels" });
  await expect(listed.getByRole("group", { name: "Sheet 1" })).toContainText(tags[FRYER.name]!);
  await expect(listed.getByRole("button", { name: "Print 1 label" })).toBeEnabled();
  await listed.getByRole("button", { name: "Close" }).click();
  await expect(listed).toHaveCount(0);

  // From the asset's own page.
  await page.goto(admin(`/assets/${FRYER.id}`));
  await page.getByRole("button", { name: `More actions for ${FRYER.name}` }).click();
  await page.getByRole("menuitem", { name: "Print label" }).click();
  const panel = page.getByRole("dialog", { name: "Print label" });
  const sheet = panel.getByRole("group", { name: "Sheet 1" });
  await expect(sheet).toContainText(FRYER.name);
  await expect(sheet).toContainText(tags[FRYER.name]!);
  await expect(sheet).toContainText("Makola · West Bellfort");
  await expect(page.getByRole("button", { name: "Print 1 label" })).toBeEnabled();
  if (shots) await page.screenshot({ path: `${shots}/labels.png` });

  // Printed, only the sheets are on paper: the copy beside the page, not the page.
  await page.emulateMedia({ media: "print" });
  await expect(panel).toBeHidden();
  await expect(page.locator("body > div [aria-label='Sheet 1']").last()).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  // The larger sheet, and a start further down a used sheet.
  await page.getByRole("combobox", { name: "Sheet" }).selectOption("5163");
  await page.getByRole("textbox", { name: "Start at label" }).fill("3");
  await expect(page.getByRole("button", { name: "Print 1 label" })).toBeEnabled();

  // The camera's film: this label's own QR code, on a card, in a room.
  const svg = await sheet
    .locator("svg")
    .first()
    .evaluate((el) => el.outerHTML);
  const paper = await page.context().browser()!.newPage();
  await paper.setViewportSize({ width: 1280, height: 960 });
  await paper.setContent(`<body style="margin:0;height:960px;background:linear-gradient(120deg,#4a4038,#2a231d);display:grid;place-items:center">
    <div style="padding:36px;background:#fbfaf6;border-radius:12px;transform:rotate(4deg);color:#111">
      <div style="width:360px;height:360px">${svg.replace("<svg", '<svg width="360" height="360"')}</div>
      <div style="font:600 22px/32px Arial;margin-top:12px">${FRYER.name}</div></div></body>`);
  film = join(tmpdir(), `makola-label-${Date.now()}.mjpeg`);
  await writeFile(film, await paper.screenshot({ type: "jpeg", quality: 92 }));
  await paper.close();

  // The label's link: the asset's page.
  await page.goto(admin(`/a/${tags[FRYER.name]}`));
  await expect(page).toHaveURL(admin(`/assets/${FRYER.id}`));
});

test("a room check counts what is typed, says what belongs elsewhere, and moves it in", async () => {
  await page.goto(admin("/assets/checks"));
  await page.getByRole("button", { name: "Start a check" }).click();
  const choose = page.getByRole("dialog", { name: "Start a check" });
  await choose.getByRole("button", { name: new RegExp(`^${ROOM.name}`) }).click();
  await expect(page).toHaveURL(/\/assets\/checks\/[0-9a-f-]{36}$/);
  checkUrl = page.url();
  await expect(page.getByRole("heading", { name: ROOM.name })).toBeVisible();
  await expect(page.getByText("0 of 5", { exact: true })).toBeVisible();

  const typed = page.getByRole("textbox", { name: "Type a label" });
  const said = page.getByRole("status", { name: "Last scan" });
  const scan = async (code: string, words: string | RegExp) => {
    await typed.fill(code);
    await typed.press("Enter");
    await expect(said).toContainText(words);
  };
  await scan(tags[STOOLS.name]!, `${STOOLS.name}: 1 of 4`);
  await scan(tags[STOOLS.name]!.toLowerCase(), `${STOOLS.name}: 2 of 4`);
  await scan(tags[KETTLE.name]!, `belongs in ${STORE.name}`);
  await scan("NOT-A-LABEL", "No asset has this label");
  await expect(page.getByText("2 of 5", { exact: true })).toBeVisible();

  const tiles = page.getByRole("radiogroup", { name: "Show" });
  await expect(tiles.getByRole("radio", { name: /To find 2/ })).toBeVisible();
  await expect(tiles.getByRole("radio", { name: /Extra 1/ })).toBeVisible();
  await expect(tiles.getByRole("radio", { name: /Unknown 1/ })).toBeVisible();

  // What belongs elsewhere is moved into the room.
  await tiles.getByRole("radio", { name: /Extra/ }).click();
  const kettle = page.getByRole("listitem").filter({ hasText: KETTLE.name });
  await expect(kettle).toContainText(`Listed in ${STORE.name}`);
  await kettle.getByRole("button", { name: "Move here" }).click();
  await expect(kettle).toContainText("Moved here");
  if (shots) await page.screenshot({ path: `${shots}/check-extra.png`, fullPage: true });
  const moved = await sql("select place_id from public.assets where id = $1", [KETTLE.id]);
  expect(moved.rows[0].place_id).toBe(ROOM.id);
});

test("with a camera, a label in view counts once", async ({ playwright }) => {
  // The full Chromium: the headless shell does not take the camera file.
  const browser = await playwright.chromium.launch({
    channel: "chromium",
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${film}`,
      `--unsafely-treat-insecure-origin-as-secure=${origin("admin")}`,
    ],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await page.context().storageState(),
    });
    const phone = await context.newPage();
    await phone.goto(checkUrl);
    await phone.getByRole("button", { name: "Scan labels" }).click();
    await expect(phone.locator("[data-reader]")).toHaveAttribute("data-reader", "wasm", { timeout: 20_000 });
    await expect(phone.getByRole("status", { name: "Last scan" }).filter({ hasText: FRYER.name })).toBeVisible({
      timeout: 20_000,
    });
    if (shots) await phone.screenshot({ path: `${shots}/check-camera.png` });
    // In view the whole time, it is counted once.
    await phone.waitForTimeout(3_000);
    const fryer = await sql(
      `select l.found from public.asset_check_lines l
       where l.check_id = $1 and l.asset_id = $2`,
      [checkUrl.split("/").pop(), FRYER.id],
    );
    expect(fryer.rows[0].found).toBe(1);
    await phone.getByRole("button", { name: "Stop camera" }).click();
  } finally {
    await browser.close();
  }
});

test("a finished check says what is missing, here and in the list", async () => {
  await page.reload();
  await expect(page.getByText("3 of 5", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Finish check" }).click();
  const confirm = page.getByRole("dialog", { name: "Finish this check?" });
  await expect(confirm).toContainText("1 asset was not found");
  await confirm.getByRole("button", { name: "Finish check" }).click();
  await expect(page.getByText(/^Finished .+ by /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish check" })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Show" }).getByRole("radio", { name: /Missing 1/ })).toBeVisible();

  if (shots) await page.screenshot({ path: `${shots}/check-finished.png`, fullPage: true });
  await page.goto(admin("/assets/checks"));
  if (shots) await page.screenshot({ path: `${shots}/checks.png` });
  const row = page.getByRole("row").filter({ hasText: ROOM.name }).first();
  await expect(row).toContainText("3 of 5");
  await expect(row.getByRole("cell").nth(3)).toHaveText("1");
});
