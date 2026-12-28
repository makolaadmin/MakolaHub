import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { cancelOpenOrders } from "./order-helpers";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";

/**
 * Scanning on the till, wherever the cursor is and whatever the scanner sends after the code
 * (ADR-152). pos-checkout.spec tests what a scan does to a sale; this one tests that it arrives.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
/** A soda-can code: 12 digits on the pack, 8 in its short form (UPC-E). */
const PLANTAIN = "042100005264";
const PLANTAIN_SHORT = "04252614";
const CHIN_CHIN = "4006381333931";
let context: BrowserContext;
let page: Page;
let restoreHours: () => Promise<void>;

/** As a scanner types: a few milliseconds between the keys. */
const scan = async (code: string, suffix: "Enter" | "Tab" | null = "Enter", delay = 5) => {
  await page.keyboard.type(code, { delay });
  if (suffix) await page.keyboard.press(suffix);
};
const box = () => page.getByRole("textbox", { name: "Scan or search an item" });
const quantity = (name: string, n: number) =>
  expect(page.getByRole("button", { name: new RegExp(`^Type the quantity of ${name}.*, ${n}$`) })).toBeVisible();
const side = (name: "Order" | "Checkout") =>
  page.getByRole("radiogroup", { name: "Till side" }).getByRole("radio", { name });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  restoreHours = await openAllDay([id("a0c1"), id("a0c2")]);
  await sql("update public.product_variants set barcode = $2, sku = '4235' where id = $1", [id("c0091"), PLANTAIN]);
  await sql("update public.product_variants set barcode = $2 where id = $1", [id("c00a1"), CHIN_CHIN]);
  context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  page = await context.newPage();
  await signInStaff(page, "pos", "unified");
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/pair`);
  await page.getByLabel("Pairing code").fill(await deviceCode("pos_terminal", `Till ${stamp}`));
  await page.getByRole("button", { name: "Pair till" }).click();
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
  await expect(async () => {
    await side("Checkout").click({ timeout: 2_000 });
    await expect(page.getByText("Scan the first item")).toBeVisible({ timeout: 2_000 });
  }).toPass();
});

test.afterAll(async () => {
  await sql("update public.product_variants set barcode = null, sku = null where id = any($1::uuid[])", [
    [id("c0091"), id("c00a1")],
  ]);
  await restoreHours?.();
  await cancelOpenOrders("d.name = $1", [`Till ${stamp}`]);
  await returnStock(stamp);
  await context?.close();
  await revokeDevices(stamp);
});

test("Enter, Tab or nothing after the code: each adds the item", async () => {
  await scan(CHIN_CHIN);
  await quantity("Peace Chin Chin", 1);
  await scan(CHIN_CHIN, "Tab");
  await quantity("Peace Chin Chin", 2);
  await expect(box()).toHaveValue("");
  await scan(CHIN_CHIN, null);
  await quantity("Peace Chin Chin", 3);
  await expect(box()).toHaveValue("");
  // A wireless scanner is slower.
  await scan(CHIN_CHIN, "Tab", 40);
  await quantity("Peace Chin Chin", 4);
});

test("the short code on a small pack is the same item as the long one", async () => {
  await scan(PLANTAIN);
  await quantity("Goya Sweet Plantain", 1);
  await scan(PLANTAIN_SHORT);
  await quantity("Goya Sweet Plantain", 2);
  await scan(`0${PLANTAIN}`);
  await quantity("Goya Sweet Plantain", 3);
});

test("a product code typed by hand adds its item (ADR-153)", async () => {
  await page.waitForTimeout(150);
  await page.keyboard.type("04235", { delay: 90 });
  await page.keyboard.press("Enter");
  await quantity("Goya Sweet Plantain", 4);
});

test("half a word in the box does not spoil the scan", async () => {
  await box().click();
  await page.keyboard.type("ric", { delay: 90 });
  await page.waitForTimeout(150);
  await scan(CHIN_CHIN);
  await quantity("Peace Chin Chin", 5);
  await expect(box()).toHaveValue("");
});

test("a scan over an open window adds nothing, and leaves its fields as they were", async () => {
  await page.getByRole("button", { name: "Customer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Customer" });
  const note = dialog.getByLabel("Order note");
  await note.fill("Leave the bag open");
  for (const suffix of ["Enter", "Tab", null] as const) {
    await scan(CHIN_CHIN, suffix);
    await expect(note).toHaveValue("Leave the bag open");
    await expect(note).toBeFocused();
  }
  await note.fill("");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await quantity("Peace Chin Chin", 5);
});

test("a scan during the payment adds nothing and says so", async () => {
  const tender = page.getByRole("button", { name: /^Tender\b/ });
  await expect(tender).toBeEnabled();
  await tender.click();
  const money = page.getByRole("region", { name: "Take payment" });
  for (const suffix of ["Enter", "Tab", null] as const) {
    await scan(CHIN_CHIN, suffix, 40);
    await expect(money.getByRole("status", { name: "Cash received" })).toHaveText("$0.00");
  }
  await expect(money).toContainText("Finish the payment first.");
  await page.keyboard.press("Escape");
  await expect(money).toBeHidden();
  await quantity("Peace Chin Chin", 5);
});

test("on the Order side a scan from the customer's name adds the item, not digits", async () => {
  await side("Order").click();
  const name = page.getByLabel("Customer name");
  await name.fill("Efua");
  await scan(CHIN_CHIN);
  await expect(name).toHaveValue("Efua");
  await expect(page.getByRole("region", { name: "Order Cart (1)" })).toContainText("Peace Chin Chin");
  await scan("12345670");
  await expect(page.getByText("No item has the barcode 12345670.")).toBeVisible();
  await expect(name).toHaveValue("Efua");
  // Typed by hand, the same digits stay where they are typed.
  await name.fill("");
  await page.keyboard.type("4006381", { delay: 90 });
  await expect(name).toHaveValue("4006381");
  await name.fill("");
  // The order has its own cart (ADR-158): the sale in Checkout is as it was.
  await side("Checkout").click();
  await quantity("Peace Chin Chin", 5);
});

test("a scan on the locked till is not tried as a password", async () => {
  await page.getByRole("button", { name: /^Ama Unified/ }).click();
  await page.getByRole("menuitem", { name: "Lock register" }).click();
  const password = page.getByRole("dialog").getByLabel("Password", { exact: true });
  await expect(password).toBeFocused();
  await scan(CHIN_CHIN);
  await expect(password).toHaveValue("");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
});
