import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { invoicePhoto, receiveItems, removeDeliveries } from "./receive-helpers";

/**
 * Inventory → Suppliers and Receive items (ADR-110, ADR-112) as the Kitchen manager
 * (`kmanager`, two-step sign-in): a supplier is added and found; a delivery from it is taken in
 * with a scan of its invoice, from a photo and with a camera; the manager reads the number, the
 * total and the costs off the scan and pays it in two parts; another is taken back; and the
 * supplier, switched off, cannot be chosen any more. One added by mistake is deleted; one with
 * deliveries cannot be. Kitchen staff cannot open Suppliers. The
 * drink's setting and stock are put back, and the spec's suppliers, deliveries and receipts
 * removed. `MAKOLA_SHOTS=<folder>` saves pictures.
 */

test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const NAME = `Accra Drinks ${run}`;
const ITEM = "Chilled Sobolo";
const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const shots = process.env.MAKOLA_SHOTS;
const admin = (path: string) => `${origin("admin")}${path}`;
let page: Page;
let offering = "";
let mode = "";
let levels: { inventory_location_id: string; variant_id: string; on_hand: string }[] = [];

const forgetAuthenticator = () =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
const shot = async (name: string) => {
  if (!shots) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${name}.png` });
};
const axe = async () => {
  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
};
const openItem = async () => {
  await page.goto(admin("/stock"));
  await page
    .getByRole("row")
    .filter({ hasText: ITEM })
    .filter({ hasText: /Kitchen|Stops|Keeps/ })
    .getByRole("button", { name: ITEM })
    .click();
  return page.getByRole("dialog", { name: ITEM });
};

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await forgetAuthenticator();
  const found = await sql(
    `select o.id::text, o.inventory_mode::text as mode from public.division_offerings o
     join public.products p on p.id = o.product_id
     join public.division_locations dl on dl.division_id = o.division_id
     where p.name = $1 and dl.id = $2`,
    [ITEM, OUTLET],
  );
  ({ id: offering, mode } = found.rows[0]);
  levels = (
    await sql(
      `select l.inventory_location_id::text, l.variant_id::text, l.on_hand::text from public.inventory_levels l
       join public.inventory_locations il on il.id = l.inventory_location_id and il.division_location_id = $2
       join public.product_variants v on v.id = l.variant_id
       join public.division_offerings o on o.product_id = v.product_id where o.id = $1`,
      [offering, OUTLET],
    )
  ).rows;
  await sql("update public.division_offerings set inventory_mode = 'tracked_allow_negative' where id = $1", [offering]);
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.setDefaultTimeout(15_000);
});

test.afterAll(async () => {
  await page?.context().close();
  await removeDeliveries(NAME, "remove");
  if (mode) {
    await sql("update public.division_offerings set inventory_mode = $2::public.inventory_mode where id = $1", [
      offering,
      mode,
    ]);
  }
  if (levels.length === 0 && offering) {
    await sql(
      `delete from public.inventory_levels l using public.product_variants v, public.division_offerings o,
              public.inventory_locations il
       where v.id = l.variant_id and o.product_id = v.product_id and o.id = $1
         and il.id = l.inventory_location_id and il.division_location_id = $2`,
      [offering, OUTLET],
    );
  }
  for (const l of levels) {
    await sql("update public.inventory_levels set on_hand = $3 where inventory_location_id = $1 and variant_id = $2", [
      l.inventory_location_id,
      l.variant_id,
      l.on_hand,
    ]);
  }
  await forgetAuthenticator();
});

test("a supplier is added and found", async () => {
  await signInStaff(page, "admin", "kmanager", "/suppliers");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/suppliers"));
  await expect(page.getByRole("heading", { level: 1, name: "Suppliers" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Suppliers" }),
  ).toHaveAttribute("aria-current", "page");

  const panel = page.getByRole("dialog", { name: "New supplier" });
  // The page may not be listening yet.
  await expect(async () => {
    await page.getByRole("button", { name: "New supplier" }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const account = panel.getByLabel("Account number");
  await panel.getByRole("button", { name: "Add supplier" }).click();
  await expect(panel.getByText("Give the supplier a name")).toBeVisible();
  await panel.getByLabel("Name").fill(NAME);
  const at = await account.boundingBox();
  await panel.getByLabel("Email").fill("not an email");
  await panel.getByRole("button", { name: "Add supplier" }).click();
  await expect(panel.getByText("This is not an email address")).toBeVisible();
  // An error moves nothing.
  expect(await account.boundingBox()).toEqual(at);
  await shot("panel-error");
  await panel.getByLabel("Email").fill("orders@example.test");
  await panel.getByLabel("Contact").fill("Ama Mensah");
  await panel.getByLabel("Phone").fill("(713) 555-0188");
  await account.fill("MK-2041");
  await panel.getByRole("button", { name: "Add supplier" }).click();
  await expect(page.getByText(`${NAME} added.`)).toBeVisible();

  // The same name again is refused, on its field.
  await page.getByRole("button", { name: "New supplier" }).click();
  await panel.getByLabel("Name").fill(NAME.toUpperCase());
  await panel.getByRole("button", { name: "Add supplier" }).click();
  await expect(panel.getByText("There is already a supplier with this name")).toBeVisible();
  await panel.getByRole("button", { name: "Cancel" }).click();

  const table = page.getByRole("table", { name: "Suppliers" });
  await shot("list");
  await page.getByRole("searchbox", { name: "Search suppliers" }).fill(`ama ${run}`);
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("(713) 555-0188");
  await page.getByRole("combobox", { name: "Show" }).selectOption("off");
  await expect(page.getByText("No matches")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await axe();
});

test("a delivery is taken in: supplier, a scan of the invoice, what arrived", async () => {
  await page.goto(admin("/stock"));
  const panel = page.getByRole("dialog", { name: "Receive items" });
  await expect(async () => {
    await page.getByRole("button", { name: "Receive items" }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await shot("receive");
  const note = panel.getByLabel("Note");
  const at = await note.boundingBox();
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(panel.getByText("Choose a supplier")).toBeVisible();
  // A new supplier is typed in the same place, and one already listed is chosen.
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption("new");
  await expect(panel.getByRole("textbox", { name: "New supplier" })).toBeFocused();
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(panel.getByText("Enter the supplier's name")).toBeVisible();
  await panel.getByRole("button", { name: "Choose from the list" }).click();
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption({ label: NAME });
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(panel.getByText("Scan the invoice")).toBeVisible();
  // None of it moved the form.
  expect(await note.boundingBox()).toEqual(at);
  await shot("receive-error");

  const form = await panel.boundingBox();
  // The camera needs https, so here a photo is chosen (the next test uses the camera).
  await panel.getByRole("button", { name: "Scan invoice" }).click();
  const scanner = page.getByRole("dialog", { name: "Scan invoice" });
  await expect(scanner.getByText("No camera here. Choose a photo or a PDF.")).toBeVisible();
  const frame = await scanner.boundingBox();
  await shot("scanner-no-camera");
  await scanner
    .getByLabel("Invoice file")
    .setInputFiles({ name: "invoice.jpg", mimeType: "image/jpeg", buffer: await invoicePhoto(page, "INV-7") });
  await expect(scanner.getByRole("img", { name: "Page 1" })).toBeVisible();
  await expect(scanner.getByText("Working…")).toHaveCount(0);
  expect(await scanner.boundingBox()).toEqual(frame);
  await shot("scanner-page");
  // The table around it is gone: the page is upright, taller than wide, and white at its corners.
  const page1 = await scanner.getByRole("img", { name: "Page 1" }).evaluate((el) => {
    const img = el as HTMLImageElement;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
    const context = canvas.getContext("2d")!;
    context.drawImage(img, 0, 0);
    const tone = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[0]!;
    const [w, h] = [canvas.width, canvas.height];
    return { ratio: h / w, corners: [tone(12, 12), tone(w - 13, 12), tone(w - 13, h - 13), tone(12, h - 13)] };
  });
  expect(page1.ratio).toBeGreaterThan(1.2);
  expect(page1.ratio).toBeLessThan(1.45);
  for (const tone of page1.corners) expect(tone).toBeGreaterThan(200);
  // It took the form's place, in the same panel: no window over another.
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(frame).toEqual(form);
  // Escape goes back to the form, as it was, without the page.
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("combobox", { name: "Supplier" }).locator("option:checked")).toHaveText(NAME);
  await expect(panel.getByRole("img", { name: "Page 1" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Scan invoice" })).toBeFocused();
  await panel.getByRole("button", { name: "Scan invoice" }).click();
  await scanner
    .getByLabel("Invoice file")
    .setInputFiles({ name: "invoice.jpg", mimeType: "image/jpeg", buffer: await invoicePhoto(page, "INV-7") });
  await scanner.getByRole("button", { name: "Use scan" }).click();
  await expect(panel.getByRole("img", { name: "Page 1" })).toBeVisible();

  // What arrived: a stock item by name, and something that is not one.
  const finder = panel.getByRole("combobox", { name: "Add an item" });
  await finder.fill("sobolo");
  await expect(panel.getByRole("listbox").getByRole("option").first()).toContainText(ITEM);
  await shot("receive-find");
  await finder.press("Enter");
  const quantity = panel.getByLabel(new RegExp(`^Quantity, ${ITEM}`));
  await expect(quantity).toBeFocused();
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(panel.getByText("How many?")).toBeVisible();
  await quantity.fill("24");
  await quantity.press("Enter");
  await expect(finder).toBeFocused();
  await finder.fill("Onions, sack");
  await panel.getByRole("option", { name: /Add “Onions, sack”/ }).click();
  await panel.getByLabel("Quantity, Onions, sack").fill("2");
  await panel.getByLabel("Note").fill("Two cases");
  await axe();
  await shot("receive-filled");
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(`Delivery from ${NAME} received.`)).toBeVisible();
  await expect(panel).toHaveCount(0);

  // The item's own panel lists it, and no longer receives.
  const item = await openItem();
  await expect(item.getByRole("region", { name: "Latest changes" })).toContainText(NAME);
  await expect(item.getByRole("radio", { name: "Receive" })).toHaveCount(0);
  await shot("item");
  await item.getByRole("button", { name: "Cancel" }).click();

  // The history is a panel over the list, and an old link opens it.
  await page.getByRole("button", { name: "History" }).click();
  await expect(page).toHaveURL(admin("/stock?history=all"));
  // Opened by its address, the page is the same as the server drew it.
  const broken: string[] = [];
  page.on("console", (m) => m.type() === "error" && /hydrat/i.test(m.text()) && broken.push(m.text()));
  await page.goto(admin("/stock/history?kind=received"));
  await expect(page).toHaveURL(admin("/stock?history=received"));
  const history = page.getByRole("dialog", { name: "Stock history" });
  await expect(history.getByRole("row").filter({ hasText: NAME })).toContainText("+24");
  expect(broken).toEqual([]);
  await axe();
  await shot("history");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(admin("/stock"));
});

test("with a camera, the page is found in view and scanned", async ({ playwright }) => {
  // The browser plays a photo of the invoice as its camera, and takes this host as secure.
  const film = join(tmpdir(), `makola-invoice-${run}.mjpeg`);
  await writeFile(film, await invoicePhoto(page, "INV-7"));
  // The full Chromium: the headless shell does not take the last setting.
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
      viewport: { width: 1366, height: 768 },
      storageState: await page.context().storageState(),
    });
    const phone = await context.newPage();
    await phone.goto(admin("/stock"));
    const panel = phone.getByRole("dialog", { name: "Receive items" });
    await expect(async () => {
      await phone.getByRole("button", { name: "Receive items" }).click({ timeout: 1_000 });
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await panel.getByRole("button", { name: "Scan invoice" }).click();
    const scanner = phone.getByRole("dialog", { name: "Scan invoice" });
    await expect(scanner.locator("polygon")).toHaveCount(1);
    if (shots) await phone.screenshot({ path: `${shots}/scanner-camera.png` });
    const frame = await scanner.boundingBox();
    await scanner.getByRole("button", { name: "Scan", exact: true }).click();
    await expect(scanner.getByRole("img", { name: "Page 1" })).toBeVisible();
    expect(await scanner.boundingBox()).toEqual(frame);
    await scanner.getByRole("button", { name: "Next page" }).click();
    const second = phone.getByRole("dialog", { name: "Scan page 2" });
    await expect(second.locator("polygon")).toHaveCount(1);
    await second.getByRole("button", { name: "Back" }).click();
    await expect(panel.getByRole("img", { name: "Page 1" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Add page" })).toBeVisible();
    // On a tablet and a phone too: one panel, everything in view.
    for (const [width, height] of [
      [820, 1180],
      [390, 844],
    ] as const) {
      await phone.setViewportSize({ width, height });
      await panel.getByRole("button", { name: "Add page" }).click();
      await expect(second.locator("polygon")).toHaveCount(1);
      await expect(phone.getByRole("dialog")).toHaveCount(1);
      await expect(second.getByRole("button", { name: "Scan", exact: true })).toBeInViewport({ ratio: 1 });
      if (shots) await phone.screenshot({ path: `${shots}/scanner-${width}.png` });
      await second.getByRole("button", { name: "Back" }).click();
    }
  } finally {
    await browser.close();
    await rm(film, { force: true });
  }
});

test("the manager reads the invoice off its scan, and pays", async () => {
  await page.goto(admin("/suppliers"));
  await page.getByRole("combobox", { name: "Show" }).selectOption("pay");
  const row = page.getByRole("table", { name: "Suppliers" }).getByRole("row").filter({ hasText: NAME });
  await expect(row).toContainText("No total yet");
  await shot("list-to-pay");
  await row.getByRole("link", { name: NAME }).click();
  await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
  const delivery = page.getByRole("table", { name: "Deliveries" }).getByRole("row").nth(1);
  await expect(delivery).toContainText("Not paid");
  await shot("supplier-deliveries");
  await delivery.getByRole("button").click();
  const panel = page.getByRole("dialog", { name: NAME });
  await expect(panel.getByRole("img", { name: "Invoice, page 1" })).toBeVisible();
  await expect(panel.getByRole("region", { name: "What arrived" })).toContainText("Not in stock list");
  await shot("delivery");
  await axe();

  await panel.getByRole("button", { name: "Invoice details" }).click();
  await panel.getByLabel("Invoice number").fill("INV-7");
  await panel.getByLabel("Invoice total").fill("62.4x");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("Like 125.50")).toBeVisible();
  await panel.getByLabel("Invoice total").fill("62.40");
  await panel.getByLabel(`Cost each, ${ITEM}`).fill("1.10");
  await panel.getByLabel("Cost each, Onions, sack").fill("18");
  await expect(panel.getByText("Items add up to $62.40")).toBeVisible();
  await shot("delivery-details");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("The invoice details were saved.")).toBeVisible();
  await expect(panel.getByText("INV-7", { exact: true })).toBeVisible();

  await panel.getByRole("button", { name: "Record payment" }).click();
  const amount = panel.getByLabel("Amount paid");
  await expect(amount).toHaveValue("62.40");
  await amount.fill("70");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(panel.getByText("This is more than is owed")).toBeVisible();
  await expect(panel.getByText("Say how it was paid")).toBeVisible();
  await amount.fill("40");
  await panel.getByLabel("Paid by").selectOption("check");
  await panel.getByLabel("Reference").fill("Check 101");
  await shot("delivery-pay");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText(`$40.00 paid to ${NAME}.`)).toBeVisible();
  await expect(panel.getByText("Part paid")).toBeVisible();
  await panel.getByRole("button", { name: "Record payment" }).click();
  await expect(amount).toHaveValue("22.40");
  await panel.getByLabel("Paid by").selectOption("cash");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(panel.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(panel.getByRole("button", { name: "Record payment" })).toHaveCount(0);

  // One was a mistake: it no longer counts, and the supplier is owed again.
  await panel.getByRole("button", { name: "Remove the payment of $22.40" }).click();
  await panel.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(panel.getByText("Say what happened")).toBeVisible();
  await panel.getByLabel("Reason").fill("Paid twice");
  await panel.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("The payment was removed.")).toBeVisible();
  await expect(panel.getByText("Part paid")).toBeVisible();
  await shot("delivery-part-paid");
  // Something is paid, so it cannot be taken back.
  await expect(panel.getByRole("button", { name: "Take back" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(delivery).toContainText("Part paid");
  await page.getByRole("combobox", { name: "Paid or not" }).selectOption("pay");
  await expect(delivery).toContainText("$62.40");
});

test("a delivery recorded wrongly is taken back, and its stock comes off", async () => {
  await page.goto(admin("/stock"));
  // Found by its header: the rows start with a tick box (ADR-126).
  const stock = page.getByRole("table", { name: "Stock" });
  const heads = await stock.getByRole("columnheader").allTextContents();
  const onHand = stock
    .getByRole("row")
    .filter({ hasText: ITEM })
    .getByRole("cell")
    .nth(heads.findIndex((h) => h.trim() === "On hand"));
  const count = await onHand.textContent();
  await receiveItems(page, { supplier: `${NAME} two`, items: [{ name: "sobolo", quantity: "5" }] });
  await expect(onHand).not.toHaveText(count!);
  await page.goto(admin("/suppliers"));
  await page.getByRole("link", { name: `${NAME} two` }).click();
  await page.getByRole("table", { name: "Deliveries" }).getByRole("row").nth(1).getByRole("button").click();
  const panel = page.getByRole("dialog", { name: `${NAME} two` });
  await panel.getByRole("button", { name: "Take back" }).click();
  await panel.getByLabel("Reason").fill("Wrong supplier");
  await shot("delivery-take-back");
  await panel.getByRole("button", { name: "Take back" }).click();
  await expect(page.getByText("The delivery was taken back.")).toBeVisible();
  await expect(panel.getByText("Taken back: Wrong supplier")).toBeVisible();
  await page.goto(admin("/stock"));
  await expect(onHand).toHaveText(count!);
});

test("its page lists the item with its cost; switched off, it cannot be chosen", async () => {
  await page.goto(admin("/suppliers"));
  const row = page
    .getByRole("table", { name: "Suppliers" })
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: NAME, exact: true }) });
  await expect(row).toContainText("$22.40");
  await row.getByRole("link", { name: NAME }).click();
  await expect(page).toHaveURL(/\/suppliers\/[0-9a-f-]{36}$/);
  await page.getByRole("radio", { name: "Items" }).click();
  const item = page.getByRole("table", { name: "Items" }).getByRole("row").filter({ hasText: ITEM });
  await expect(item).toContainText("24");
  await expect(item).toContainText("$1.10");
  await expect(page.getByRole("link", { name: "(713) 555-0188" })).toHaveAttribute("href", "tel:7135550188");
  await shot("supplier-items");
  await axe();
  await page.getByRole("radio", { name: "Deliveries" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("supplier-phone");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.goto(admin("/suppliers"));
  await expect(row).toBeVisible();
  await shot("list-phone");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.goto(admin("/stock"));
  const receive = page.getByRole("dialog", { name: "Receive items" });
  const start = async () =>
    expect(async () => {
      await page.getByRole("button", { name: "Receive items" }).click({ timeout: 1_000 });
      await expect(receive).toBeVisible({ timeout: 1_000 });
    }).toPass();
  await start();
  await shot("receive-phone");
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.goto(admin("/suppliers"));
  await row.getByRole("link", { name: NAME }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  const panel = page.getByRole("dialog", { name: NAME });
  await panel.getByLabel("Notes").fill("Delivers on Tuesdays");
  await panel.getByText("In use").click();
  await shot("panel-edit");
  await panel.getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByText(`${NAME} saved.`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Notes" })).toContainText("Delivers on Tuesdays");
  await expect(page.getByText("Off", { exact: true })).toBeVisible();

  await page.goto(admin("/stock"));
  await start();
  await expect(receive.getByRole("option", { name: `${NAME} two` })).toHaveCount(1);
  await expect(receive.getByRole("option", { name: NAME, exact: true })).toHaveCount(0);
});

test("a supplier added by mistake is deleted; one with deliveries is kept", async () => {
  await sql("insert into public.suppliers (name) values ($1)", [`${NAME} typo`]);
  await page.goto(admin("/suppliers"));
  await page.getByRole("link", { name: `${NAME} typo` }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  let panel = page.getByRole("dialog", { name: `${NAME} typo` });
  await panel.getByRole("button", { name: "Delete", exact: true }).click();
  // The second step swaps the panel's content, with no dialog over it.
  await expect(panel.getByText("goes from the list for good")).toBeVisible();
  await expect(panel.getByLabel("Name")).toHaveCount(0);
  await shot("supplier-delete");
  await panel.getByRole("button", { name: "Delete supplier" }).click();
  await expect(page).toHaveURL(admin("/suppliers?deleted=1"));
  await expect(page.getByRole("status").getByText("The supplier was deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: `${NAME} typo` })).toHaveCount(0);
  expect(
    (await sql("select count(*)::int as n from public.suppliers where name = $1", [`${NAME} typo`])).rows[0].n,
  ).toBe(0);

  await page.getByRole("link", { name: NAME, exact: true }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  panel = page.getByRole("dialog", { name: NAME });
  await panel.getByRole("button", { name: "Delete", exact: true }).click();
  await panel.getByRole("button", { name: "Delete supplier" }).click();
  await expect(panel.getByText("so it is kept. Switch off In use instead.")).toBeVisible();
  await expect(panel.getByLabel("Name")).toHaveValue(NAME);
  await page.keyboard.press("Escape");
});

test("a supplier with more than 50 deliveries has pages, and paying the last one on a page shows the one before", async () => {
  await sql(
    `with s as (insert into public.suppliers (name) values ($1) returning id)
     insert into public.stock_deliveries (id, division_location_id, supplier_id, invoice_number, total_cents, received_at)
     select gen_random_uuid(), $2, s.id, 'P-' || n, 1000, now() - make_interval(hours => n) from s, generate_series(1, 51) n`,
    [`${NAME} many`, OUTLET],
  );
  await page.goto(admin("/suppliers"));
  await page.getByRole("link", { name: `${NAME} many` }).click();
  const rows = page.getByRole("table", { name: "Deliveries" }).locator("tbody").getByRole("row");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(rows).toHaveCount(50);
  await expect(page.getByText("1–50 of 51")).toBeVisible();
  await pages.getByRole("button", { name: "Next page" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("P-51");
  await expect(page.getByText("51–51 of 51")).toBeVisible();
  await pages.getByRole("button", { name: "Page 1", exact: true }).click();
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText("P-1");

  await page.getByRole("combobox", { name: "Paid or not" }).selectOption("pay");
  await pages.getByRole("button", { name: "Next page" }).click();
  await expect(rows).toHaveCount(1);
  await shot("supplier-page-two");
  await rows.getByRole("button").click();
  const panel = page.getByRole("dialog", { name: `${NAME} many` });
  await panel.getByRole("button", { name: "Record payment" }).click();
  await panel.getByLabel("Paid by").selectOption("cash");
  await panel.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText(`$10.00 paid to ${NAME} many.`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(50);
  await expect(pages).toHaveCount(0);
});

test("Kitchen staff cannot open Suppliers", async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff, "admin", "kstaff", "/suppliers");
  await expect(staff.getByRole("heading", { level: 1, name: "Suppliers" })).toHaveCount(0);
  await expect(staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Suppliers" })).toHaveCount(
    0,
  );
  await staff.context().close();
});
