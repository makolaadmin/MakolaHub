import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openAllDay, resetThrottling, signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";
import { cancelOpenOrders } from "./order-helpers";
import { deviceCode, id, returnStock, revokeDevices } from "./till-helpers";

/**
 * Who a Checkout sale is for (ADR-151): a saved customer found by name, phone or email while the
 * cashier types, a new one in the same window when nobody is found, and what the list may show.
 * And the window beside it, Extras: a promo code.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
const PLANTAIN = "0036000291452";
/** A word no real customer has, and this run's own numbers in an area code nobody has. */
const word = `Zq${stamp.slice(-5)}`;
const line = String(Date.now()).slice(-4);
const next = String((Number(line) + 1) % 10_000).padStart(4, "0");
const EFUA = { name: `${word} Efua`, phone: `+1200555${line}`, email: `efua.${stamp}@example.test` };
const KOFI = { name: `${word} Kofi`, email: `kofi.${stamp}@example.test` };
const BLOCKED = `${word} Blocked`;

let context: BrowserContext;
let page: Page;
let restoreHours: () => Promise<void>;

const shot = async (name: string) => {
  if (process.env.MAKOLA_SHOTS) await page.screenshot({ path: `${process.env.MAKOLA_SHOTS}/${name}.png` });
};
const dialog = () => page.getByRole("dialog", { name: "Customer" });
const box = () => dialog().getByRole("combobox", { name: "Find a customer" });
const option = (name: string | RegExp) => dialog().getByRole("option", { name });
const done = () => dialog().getByRole("button", { name: "Done" });
const saved = () => dialog().getByRole("group", { name: "Saved customer" });
const fresh = () => dialog().getByRole("group", { name: "New customer" });
const onSale = (name: string) => page.getByRole("button", { name, exact: true });
/** Opens the window, with nobody on the sale. */
const openEmpty = async () => {
  // Again when the click came before the page was ready.
  await expect(async () => {
    if (!(await dialog().isVisible()))
      await page.getByRole("region", { name: /^Sale/ }).locator("button:has(svg.lucide-user-plus)").click();
    await expect(dialog()).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const off = dialog().getByRole("button", { name: /^(Take this customer off the sale|Search again)$/ });
  if (await off.isVisible()) {
    await off.click();
    await expect(box()).toBeFocused();
  }
  await box().fill("");
};
const records = async (where: string, values: unknown[]) =>
  (await sql(`select id, full_name, phone_e164, email::text from public.customers where ${where}`, values)).rows;
const axe = async () =>
  expect(
    (await new AxeBuilder({ page }).setLegacyMode().withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze())
      .violations,
  ).toEqual([]);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  restoreHours = await openAllDay([id("a0c1"), id("a0c2")]);
  await sql("update public.product_variants set barcode = $2 where id = $1", [id("c0091"), PLANTAIN]);
  await sql(
    `insert into public.customers (full_name, phone_e164, email, created_via, blocked_at, blocked_reason) values
       ($1, $2, $3, 'pos', null, null), ($4, null, $5, 'pos', null, null), ($6, null, null, 'pos', now(), 'Test')`,
    [EFUA.name, EFUA.phone, EFUA.email, KOFI.name, KOFI.email, BLOCKED],
  );
  context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await signInStaff(page, "pos", "unified");
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/pair`);
  await page.getByLabel("Pairing code").fill(await deviceCode("pos_terminal", `Till ${stamp}`));
  await page.getByRole("button", { name: "Pair till" }).click();
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
  const side = page.getByRole("radiogroup", { name: "Till side" }).getByRole("radio", { name: "Checkout" });
  await expect(async () => {
    await side.click({ timeout: 2_000 });
    // The page itself, not only the switch: a click before it is ready is undone.
    await expect(page.getByRole("region", { name: "Sale 1" })).toBeVisible({ timeout: 2_000 });
  }).toPass();
});

test.afterAll(async () => {
  await sql("update public.product_variants set barcode = null where id = $1", [id("c0091")]);
  await restoreHours?.();
  await cancelOpenOrders("d.name = $1", [`Till ${stamp}`]);
  await returnStock(stamp);
  await context?.close();
  await revokeDevices(stamp);
  // This run's customers; one with an order stays with it, until `pnpm db:clean-test`.
  await sql(
    `delete from public.customers c where c.full_name like $1
     and not exists (select 1 from public.orders o where o.customer_id = c.id)`,
    [`${word}%`],
  );
});

test("a name lists saved customers with their numbers partly hidden; the keyboard picks one", async () => {
  await openEmpty();
  await expect(box()).toBeFocused();
  // Small, and as wide as the till's other small windows.
  const size = (await dialog().boundingBox())!;
  expect(size.width).toBe(400);
  expect(size.height).toBeLessThan(330);
  await shot("customer-1-open");
  await axe();

  await box().pressSequentially(word);
  await expect(option(EFUA.name)).toContainText(`(200) •••-${line}`);
  await expect(option(KOFI.name)).toContainText("ko•••@example.test");
  await expect(option(BLOCKED)).toHaveAttribute("aria-disabled", "true");
  await expect(dialog().getByRole("status")).toHaveText("3 saved");
  // Never the whole number or email of someone who was not chosen.
  await expect(dialog()).not.toContainText(`555-${line}`);
  await expect(dialog()).not.toContainText(EFUA.email);
  // Its top stays where it was.
  expect((await dialog().boundingBox())!.y).toBe(size.y);
  await shot("customer-2-matches");
  await axe();

  // A blocked customer cannot be picked, by tap or by key.
  await option(BLOCKED).click({ force: true });
  await expect(box()).toHaveValue(word);
  await page.keyboard.press("ArrowDown");
  await expect(option(BLOCKED)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(saved()).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(option(EFUA.name)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(saved()).toContainText(EFUA.name);
  await expect(saved()).toContainText(`(200) 555-${line}`);
  await shot("customer-3-picked");
  await axe();
  await expect(done()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog()).toHaveCount(0);
  await expect(onSale(EFUA.name)).toBeVisible();

  // Escape empties the box first, then closes the window.
  await openEmpty();
  await box().fill(word);
  await page.keyboard.press("Escape");
  await expect(box()).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog()).toHaveCount(0);
});

test("the last four digits, an email or a whole number find them too; a tap picks", async () => {
  await openEmpty();
  await box().fill(line);
  await expect(option(EFUA.name)).toBeVisible();
  await box().fill(`kofi.${stamp}@`);
  await expect(option(KOFI.name)).toBeVisible();
  await expect(option(EFUA.name)).toHaveCount(0);
  await option(KOFI.name).click();
  await expect(saved()).toContainText(KOFI.name);

  // Two letters are not enough to search with: the rest of the window stays.
  await openEmpty();
  await box().fill(word.slice(0, 2));
  await expect(dialog().getByLabel("Order note")).toBeVisible();
  // A whole number that is one person's is that person.
  await box().fill(`200 555 ${line}`);
  await expect(saved()).toContainText(EFUA.name);
  await done().click();
  await expect(onSale(EFUA.name)).toBeVisible();
});

test("nobody found: the same words start a new customer, whose number is checked", async () => {
  await openEmpty();
  await box().pressSequentially(`${word} Abena`);
  // Enter before the answer waits for it.
  await page.keyboard.press("Enter");
  await expect(fresh().getByLabel("Customer name")).toHaveValue(`${word} Abena`);
  await expect(fresh().getByLabel("Phone number")).toBeFocused();
  await shot("customer-4-new");
  await axe();
  await page.keyboard.type("555 01");
  await page.keyboard.press("Enter");
  await expect(fresh().getByRole("alert")).toHaveText("Enter the number with its area code.");
  await axe();

  // A number that is already somebody's brings that customer, under the name given today.
  await fresh().getByLabel("Phone number").fill(`200555${line}`);
  await expect(saved()).toContainText(`${word} Abena`);
  await done().click();
  await expect(onSale(`${word} Abena`)).toBeVisible();

  // What was found is said for each kind of search.
  await openEmpty();
  await box().fill(`${word} Nobody`);
  await expect(dialog().getByRole("status")).toHaveText("Nobody saved by this name.");
  expect((await dialog().boundingBox())!.height).toBeLessThan(330);
  await shot("customer-5-nobody");
  await box().fill(`${stamp}@nobody`);
  await expect(dialog().getByRole("status")).toHaveText("Nobody saved with this email.");
  await option(/^Add/).click();
  await expect(fresh().getByLabel("Customer email")).toHaveValue(`${stamp}@nobody`);
  await expect(fresh().getByLabel("Customer name")).toBeFocused();
  await done().click();
  await expect(fresh().getByRole("alert")).toHaveText("Enter the whole email address.");

  // A name alone is enough for a walk-in, and Done keeps it as typed.
  await openEmpty();
  await box().fill(`${word} Walk`);
  await done().click();
  await expect(onSale(`${word} Walk`)).toBeVisible();
  expect(await records("full_name = any($1)", [[`${word} Abena`, `${word} Walk`]])).toHaveLength(0);
});

test("while it searches and when it cannot, the window says so and a customer can still be added", async () => {
  await openEmpty();
  let mode: "slow" | "down" = "slow";
  await page.route(`${origin("pos")}/**`, async (route) => {
    if (route.request().method() !== "POST" || !(route.request().postData() ?? "").includes(word))
      return route.continue();
    if (mode === "down") return route.abort();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    return route.continue();
  });
  await box().fill(word);
  await expect(dialog().getByRole("status")).toHaveText("Searching…");
  await shot("customer-6-searching");
  await expect(option(EFUA.name)).toBeVisible();
  mode = "down";
  await box().fill(`${word} E`);
  await expect(dialog().getByRole("alert")).toContainText("Saved customers could not be read.");
  await expect(option(/^Add/)).toBeVisible();
  await shot("customer-7-error");
  await axe();
  await page.unrouteAll({ behavior: "wait" });
  await dialog().getByRole("button", { name: "Try again" }).click();
  await expect(option(EFUA.name)).toBeVisible();
  await box().fill("");
  await page.keyboard.press("Escape");
});

test("the pickup calendar takes the window's place, and the window fits every till", async () => {
  await openEmpty();
  await dialog()
    .getByRole("button", { name: /^Pickup time/ })
    .click();
  const pickup = page.getByRole("dialog", { name: "Pickup" });
  await expect(pickup).toBeVisible();
  // Never a window over a window.
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await pickup.getByRole("button", { name: "ASAP" }).click();
  await pickup.getByRole("button", { name: "Use time" }).click();
  await expect(dialog().getByRole("button", { name: "Pickup time: ASAP" })).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await dialog().getByLabel("Order note").fill("Two bags");

  for (const [width, height] of [
    [1024, 640],
    [1024, 768],
    [1920, 1080],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openEmpty();
    await box().fill(word);
    await expect(option(EFUA.name)).toBeVisible();
    await expect(done()).toBeInViewport({ ratio: 1 });
    await option(/^Add/).click();
    await expect(done()).toBeInViewport({ ratio: 1 });
    await shot(`customer-new-${width}x${height}`);
    // Big enough for a finger.
    for (const field of await dialog().getByRole("textbox").all())
      expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await openEmpty();
  await page.keyboard.press("Escape");
});

test("the sale is saved for the customer picked, and a new one is kept once", async () => {
  const pay = async () => {
    await page.keyboard.type(PLANTAIN);
    await page.keyboard.press("Enter");
    const tender = page.getByRole("button", { name: /^Tender\b/ });
    await expect(tender).toBeEnabled();
    await tender.click();
    const money = page.getByRole("region", { name: "Take payment" });
    await money.getByRole("button", { name: "Card", exact: true }).click();
    await money.getByRole("button", { name: /^Accept/ }).click();
    await page.getByRole("button", { name: "Next customer" }).click();
  };
  const last = async () =>
    (
      await sql(
        `select o.customer_id, o.contact_name, o.contact_phone_e164 as phone from public.orders o
         join public.devices d on d.id = o.pos_device_id where d.name = $1 order by o.placed_at desc limit 1`,
        [`Till ${stamp}`],
      )
    ).rows[0];

  await openEmpty();
  await box().fill(word);
  await option(EFUA.name).click();
  await done().click();
  await pay();
  const [efua] = await records("email = $1", [EFUA.email]);
  expect(await last()).toEqual({ customer_id: efua.id, contact_name: EFUA.name, phone: EFUA.phone });

  // New: saved with the sale, then found like anyone else.
  const added = { name: `${word} Yaw`, phone: `+1200556${next}`, email: `yaw.${stamp}@example.test` };
  await openEmpty();
  await box().fill(added.name);
  await expect(dialog().getByRole("status")).toHaveText("Nobody saved by this name.");
  await page.keyboard.press("Enter");
  await page.keyboard.type(added.phone.slice(2));
  await fresh().getByLabel("Customer email").fill(added.email);
  await done().click();
  await pay();
  const [yaw, ...others] = await records("phone_e164 = $1", [added.phone]);
  expect(others).toHaveLength(0);
  expect(yaw).toMatchObject({ full_name: added.name, email: added.email });
  expect(await last()).toMatchObject({ customer_id: yaw.id });
  await openEmpty();
  await box().fill(next);
  await option(added.name).click();
  await done().click();
  await pay();
  expect(await last()).toMatchObject({ customer_id: yaw.id });
  expect(await records("full_name = $1", [added.name])).toHaveLength(1);
});

test("Extras is a small window: a refused code moves nothing, a good one shows what it takes off", async () => {
  const code = `T${stamp.slice(-6)}`.toUpperCase();
  await sql("insert into public.promo_codes (division_id, code, kind, value) values ($1, $2, 'percent', 10)", [
    id("00d2"),
    code,
  ]);
  const extras = page.getByRole("dialog", { name: "Extras" });
  const field = extras.getByLabel("Promo code");
  const apply = extras.getByRole("button", { name: "Apply" });
  try {
    await page.keyboard.type(PLANTAIN);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /^Tender \$/ })).toBeEnabled();
    await page.getByRole("button", { name: /^Extras/ }).click();
    const size = await extras.boundingBox();
    expect(size!.width).toBeLessThanOrEqual(400);
    expect(size!.height).toBeLessThanOrEqual(240);
    // Apply comes with something to apply.
    await expect(apply).toBeHidden();
    await field.fill("nope99");
    await expect(field).toHaveValue("NOPE99");
    expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await field.press("Enter");
    await expect(extras.getByRole("status")).toHaveText("This code is not valid.");
    expect(await extras.boundingBox()).toEqual(size);
    await axe();
    await shot("extras-1-refused");

    await field.fill(code);
    await apply.click();
    const used = extras.getByRole("group", { name: "Promo code" });
    await expect(used).toContainText(code);
    await expect(used).toContainText(/−\s*\$\d+\.\d\d/);
    await expect(extras.getByRole("status")).toBeEmpty();
    await axe();
    await shot("extras-2-applied");
    await used.getByRole("button", { name: "Remove the code" }).click();
    await expect(field).toBeVisible();
    await extras.getByRole("button", { name: "Done" }).click();
    await expect(extras).toBeHidden();
  } finally {
    await sql("delete from public.promo_codes where code = $1", [code]);
  }
});

test("the Order side's list hides part of the number too; the customer picked shows it whole", async () => {
  const side = page.getByRole("radiogroup", { name: "Till side" });
  const name = page.getByRole("combobox", { name: "Customer name" });
  const phone = page.getByRole("combobox", { name: "Phone number" });
  const listed = page.getByRole("listbox", { name: "Saved customers" }).getByRole("option");
  await expect(async () => {
    await side.getByRole("radio", { name: "Order" }).click({ timeout: 2_000 });
    await expect(name).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await name.fill(word);
  await expect(listed.filter({ hasText: EFUA.name })).toContainText(`(200) •••-${line}`);
  await expect(listed.filter({ hasText: KOFI.name })).toContainText("ko•••@example.test");
  await expect(page.getByRole("listbox", { name: "Saved customers" })).not.toContainText(`555-${line}`);
  // Faded in: until then its grey is too pale to measure.
  await expect(page.getByRole("listbox", { name: "Saved customers" })).toHaveCSS("opacity", "1");
  await axe();
  await shot("customer-order-side");
  await listed.filter({ hasText: EFUA.name }).click();
  await expect(phone).toHaveValue(`(200) 555-${line}`);
  await phone.fill("");
  await name.fill("");
  await expect(async () => {
    await side.getByRole("radio", { name: "Checkout" }).click({ timeout: 2_000 });
    await expect(page.getByRole("region", { name: /^Sale/ })).toBeVisible({ timeout: 2_000 });
  }).toPass();
});

test("a cashier who may not add customers can still give the sale a name", async () => {
  // The page's own data, before it is read. As long as "true": it is read by its length.
  await page.addInitScript(() => {
    const parts: unknown[][] = [];
    parts.push = (...added) => {
      for (const part of added)
        if (typeof part[1] === "string")
          part[1] = part[1].replace('"can_create_customers":true', '"can_create_customers":null');
      return Array.prototype.push.apply(parts, added);
    };
    (window as unknown as { __next_f: unknown }).__next_f = parts;
  });
  await page.reload();
  await openEmpty();
  await box().fill(`200556${line}`);
  await expect(dialog().getByRole("status")).toHaveText("Nobody saved with this number. A manager can add them.");
  await expect(dialog().getByRole("option")).toHaveCount(0);
  await box().fill(`${word} Guest`);
  await option(/^Use .* for this sale$/).click();
  await expect(fresh().getByLabel("Customer name")).toHaveValue(`${word} Guest`);
  await expect(fresh().getByLabel("Phone number")).toHaveCount(0);
  await expect(fresh().getByLabel("Customer email")).toHaveCount(0);
  await done().click();
  await expect(onSale(`${word} Guest`)).toBeVisible();
});
