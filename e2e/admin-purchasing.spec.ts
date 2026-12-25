import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { removeDeliveries, trackStock } from "./receive-helpers";

/**
 * Inventory → Purchase orders (ADR-115) as the Kitchen manager (`kmanager`, two-step sign-in):
 * an order is drafted, printed, copied and marked as ordered; it comes in two parts, from Stock
 * and from its own page; the invoice charges more than expected; the next order offers the item
 * at its last cost, and is cancelled. The drink's setting and stock are put back, and the spec's
 * supplier, orders and deliveries removed. `MAKOLA_SHOTS=<folder>` saves pictures.
 */

test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const NAME = `Tema Wholesale ${run}`;
const ITEM = "Chilled Sobolo";
const shots = process.env.MAKOLA_SHOTS;
const admin = (path: string) => `${origin("admin")}${path}`;
let page: Page;
let restore: (() => Promise<void>) | undefined;
let number = "";
let address = "";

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
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
};
/** Presses a button until its panel opens: the page may not be listening yet. */
const open = async (button: string, title: string | RegExp) => {
  const panel = page.getByRole("dialog", { name: title });
  await expect(async () => {
    await page.getByRole("button", { name: button }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return panel;
};
const cells = (name: string) =>
  page.getByRole("table", { name: "Items ordered" }).getByRole("row").filter({ hasText: name }).getByRole("cell");
const fits = async () =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await forgetAuthenticator();
  restore = await trackStock(ITEM, "00000000-0000-4000-8000-00000000a0c1");
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.setDefaultTimeout(15_000);
});

test.afterAll(async () => {
  await page?.context().close();
  await removeDeliveries(NAME, "remove");
  await restore?.();
  await forgetAuthenticator();
});

test("an order is drafted for a new supplier", async () => {
  await signInStaff(page, "admin", "kmanager", "/purchase-orders");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Purchase orders" })).toBeVisible();
  await shot("orders-empty");

  const panel = await open("New order", "New purchase order");
  const note = panel.getByLabel("Note to the supplier");
  // Measured once the panel has slid in.
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const at = await note.boundingBox();
  await panel.getByRole("button", { name: "Save draft" }).click();
  await expect(panel.getByText("Choose a supplier")).toBeVisible();
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption("new");
  await panel.getByRole("textbox", { name: "New supplier" }).fill(NAME);
  await panel.getByRole("button", { name: "Save draft" }).click();
  await expect(panel.getByText("Add what to order")).toBeVisible();
  // An error moves nothing.
  expect(await note.boundingBox()).toEqual(at);

  const finder = panel.getByRole("combobox", { name: "Add an item" });
  await finder.fill("sobolo");
  await finder.press("Enter");
  await page.keyboard.type("24");
  await panel.getByRole("textbox", { name: `Cost each, ${ITEM}` }).fill("1.10");
  await expect(panel.getByText("$26.40")).toBeVisible();
  await finder.fill("Onions, sack");
  await finder.press("Enter");
  await panel.getByRole("button", { name: "Save draft" }).click();
  await expect(panel.getByText("How many?")).toBeVisible();
  await page.keyboard.type("3");
  await note.fill("Before noon, please");
  await shot("order-form");
  await axe();
  await panel.getByRole("button", { name: "Save draft" }).click();

  await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f-]{36}$/);
  address = page.url();
  number = (await page.getByRole("heading", { level: 1 }).textContent())!.match(/PO-\d+/)![0];
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Draft");
  await shot("order-draft");
});

test("it is printed, copied and marked as ordered", async () => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-printed", document.title);
  });
  await page.getByRole("button", { name: "Print" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", `${number} ${NAME}`);
  await page.emulateMedia({ media: "print" });
  const paper = page.locator("article", { hasText: "Wanted by" }).or(page.locator("article", { hasText: number }));
  await expect(paper).toBeVisible();
  await expect(paper).toContainText("Before noon, please");
  await expect(paper).toContainText("$26.40");
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await shot("order-paper");
  await page.emulateMedia({ media: "screen" });
  await expect(paper).toBeHidden();

  await page.getByRole("button", { name: "Copy as text" }).click();
  await expect(page.getByText(`${number} copied.`)).toBeVisible();
  await page.getByRole("button", { name: "Mark as ordered" }).click();
  await expect(page.getByText(`${number} is marked as ordered.`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Receive items" })).toBeVisible();

  await page.goto(admin("/purchase-orders"));
  const row = page.getByRole("table", { name: "Purchase orders" }).getByRole("row").filter({ hasText: NAME });
  await expect(row).toContainText("Ordered");
  // What was copied, pasted where it can be read.
  const search = page.getByRole("searchbox", { name: "Search purchase orders" });
  await expect(async () => {
    await search.focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+v");
    expect(await search.inputValue()).toContain(`order ${number}`);
  }).toPass();
  await search.fill(run);
  await expect(page).toHaveURL(new RegExp(`q=${run}`));
  await expect(row).toBeVisible();
  await page.getByRole("combobox", { name: "Status" }).selectOption("received");
  await expect(page.getByText("No orders match")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(row).toBeVisible();
  await shot("orders");
  await axe();
});

test("part of it is received on Stock, the rest from its page", async () => {
  await page.goto(admin("/stock"));
  let panel = await open("Receive items", "Receive items");
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption({ label: NAME });
  // Its only open order fills the list, without costs.
  await expect(panel.getByRole("combobox", { name: "Purchase order" })).toContainText(number);
  const sobolo = panel.getByRole("textbox", { name: `Quantity, ${ITEM}` });
  const onions = panel.getByRole("textbox", { name: "Quantity, Onions, sack" });
  await expect(sobolo).toHaveValue("24");
  await expect(onions).toHaveValue("3");
  await expect(panel).not.toContainText("$");
  // Not on an order: the list is empty again, and back.
  await panel.getByRole("combobox", { name: "Purchase order" }).selectOption({ label: "None" });
  await expect(sobolo).toHaveCount(0);
  await panel.getByRole("combobox", { name: "Purchase order" }).selectOption({ label: number });
  await sobolo.fill("20");
  await onions.fill("");
  await panel.getByText("No invoice came").click();
  await shot("receive-order");
  await axe();
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(`Delivery from ${NAME} received.`)).toBeVisible();

  await page.goto(address);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Partly received");
  await expect(cells(ITEM).nth(2)).toHaveText("20");
  await expect(cells(ITEM).nth(3)).toHaveText("4");
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await shot("order-part");
  await axe();

  panel = await open("Receive items", "Receive items");
  await expect(panel.getByRole("combobox", { name: "Supplier" }).locator("option:checked")).toHaveText(NAME);
  await expect(panel.getByRole("textbox", { name: `Quantity, ${ITEM}` })).toHaveValue("4");
  await panel.getByText("No invoice came").click();
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Received$/);
  await expect(page.getByRole("button", { name: "Receive items" })).toHaveCount(0);
});

test("another price on the invoice stands out", async () => {
  await page
    .getByRole("region", { name: "Deliveries" })
    .or(page.locator("main"))
    .getByRole("listitem")
    .getByRole("button")
    .first()
    .click();
  const panel = page.getByRole("dialog", { name: NAME });
  await expect(panel.getByRole("link", { name: number })).toBeVisible();
  await panel.getByRole("button", { name: "Invoice details" }).click();
  const cost = panel.getByRole("textbox", { name: `Cost each, ${ITEM}` });
  await cost.fill("1.25");
  await expect(panel.getByText("Ordered at $1.10")).toBeVisible();
  await shot("invoice-differs");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("The invoice details were saved.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cells(ITEM).filter({ hasText: "Invoice $1.25" })).toBeVisible();
  await shot("order-received");
});

test("the next order offers the item at its last cost, and is cancelled", async () => {
  await page.goto(admin("/purchase-orders"));
  const panel = await open("New order", "New purchase order");
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption({ label: NAME });
  await expect(panel.getByRole("textbox", { name: `Cost each, ${ITEM}` })).toHaveValue("1.25");
  await panel.getByRole("button", { name: "Save draft" }).click();
  await expect(panel.getByText("Fill in how many of something")).toBeVisible();
  await panel.getByRole("textbox", { name: `Quantity, ${ITEM}` }).fill("12");
  await shot("order-offered");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("order-form-phone");
  await fits();
  await panel.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Draft");
  await shot("order-phone");
  await fits();
  await page.setViewportSize({ width: 1366, height: 768 });

  // Changed, then ordered, then cancelled with its reason.
  const edit = await open("Edit", /^Edit PO-/);
  await edit.getByRole("textbox", { name: `Quantity, ${ITEM}` }).fill("18");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(cells(ITEM).nth(1)).toHaveText("18");
  await page.getByRole("button", { name: "Mark as ordered" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ordered");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel order" }).click();
  const ask = page.getByRole("dialog", { name: /^Cancel PO-/ });
  await ask.getByRole("button", { name: "Cancel order" }).click();
  await expect(ask.getByText("Say why")).toBeVisible();
  await ask.getByLabel("Reason").fill("Too dear");
  await ask.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Cancelled");
  await expect(page.getByText("Too dear")).toBeVisible();
  await page.goto(admin("/purchase-orders"));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("table", { name: "Purchase orders" })).toBeVisible();
  await shot("orders-phone");
  await fits();
});
