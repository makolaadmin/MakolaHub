import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { IS_LOCAL, origin } from "./env";
import { checkoutFromCart, checkoutReady, expectInCart } from "./cart-helpers";
import { cancelOpenOrders, notYetAccepted } from "./order-helpers";

/**
 * Checkout of a Kitchen order, on the main site (roadmap M2.4 and M5.3): guest and signed-in pickup orders, the
 * "Prices changed" confirmation, one order per idempotency key, confirmation,
 * tracking and cancellation (FR-C-14…20, FR-C-30, FR-C-32, FR-C-34, FR-C-48).
 */

async function addSoboloAndCheckout(page: Page) {
  await page.goto(`${origin("kitchen")}/#drinks`);
  // The hash is applied in the browser, so this waits for hydration: a tap before it is lost.
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await checkoutFromCart(page);
  await expect(page).toHaveURL(`${origin(null)}/checkout`);
  await expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible();
  await checkoutReady(page);
}

const place = (page: Page) => page.getByRole("button", { name: /^Place Order/ });

// Guest orders from this machine count against one address's limit (ADR-130); start each run afresh.
test.beforeAll(async () => {
  if (IS_LOCAL) await resetThrottling();
});

// The addresses a test orders with, cancelled after it the staff's way, so the Dashboard's figures
// do not climb. Tests here run side by side: each worker cancels only its own test's orders.
const ordered: string[] = [];
let testStarted = new Date();
test.beforeEach(() => {
  testStarted = new Date();
});
test.afterEach(async () => {
  const emails = ordered.splice(0);
  if (IS_LOCAL && emails.length)
    await cancelOpenOrders("o.contact_email = any($1) and o.placed_at >= $2", [emails, testStarted]);
});

test("a guest places a pickup order, sees it, and can cancel it", async ({ page }) => {
  await addSoboloAndCheckout(page);
  await expect(page.getByRole("region", { name: /^Your order/ })).toContainText("Chilled Sobolo");

  // Missing details are named, and nothing typed is lost.
  await page.getByLabel("First name").fill("Ama");
  await page.getByLabel("Last name").fill("Mensah");
  await place(page).click();
  await expect(page.getByText("Enter your phone number")).toBeVisible();
  await expect(page.getByLabel("First name")).toHaveValue("Ama");

  await page.getByLabel("Phone").fill("(713) 555-0142");
  await page.getByLabel("Email").fill("ama.guest@example.test");
  ordered.push("ama.guest@example.test");
  await place(page).click();

  await expect(page).toHaveURL(/\/orders\/MK-\d{6}-\d+\?placed=1$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Thank you, Ama!" })).toBeVisible();
  await expect(page.getByText("Pay $4.87 at pickup")).toBeVisible();
  // The ordered lines left the cart.
  await expect((await page.request.get(`${origin("kitchen")}/api/cart`)).json()).resolves.toMatchObject({ count: 0 });

  // The guest's tracking token is in an HttpOnly cookie, never in the URL.
  const cookies = await page.context().cookies(origin(null));
  expect(cookies.find((c) => c.name === "mk-orders")?.httpOnly).toBe(true);
  expect(page.url()).not.toMatch(/[0-9a-f]{64}/);

  if (IS_LOCAL) {
    await notYetAccepted(new URL(page.url()).pathname.split("/")[2]!);
    await page.reload();
  }
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByText("Your order has been cancelled.")).toBeVisible();
  await expect(page.getByText("This order was cancelled. Nothing is owed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
});

test("the pickup picker opens from Schedule and closes once a time is chosen", async ({ page }) => {
  await addSoboloAndCheckout(page);
  const picker = page.getByRole("dialog", { name: "Schedule pickup" });
  // Hidden until wanted.
  await expect(picker).toHaveCount(0);
  // Choosing Schedule opens it; clicking Schedule again (already chosen when the Kitchen is closed) does too.
  await page.getByText("Schedule", { exact: true }).click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await page.getByText("Schedule", { exact: true }).click();

  const dates = picker.getByRole("group", { name: "Pickup date" }).locator("button:not([disabled])");
  await dates.last().click();
  await expect(dates.last()).toHaveAttribute("aria-pressed", "true");
  await expect(picker).toBeVisible();

  const time = picker.getByRole("group", { name: "Pickup time" }).getByRole("button").nth(2);
  const label = (await time.textContent()) ?? "";
  await time.click();
  await expect(picker).toHaveCount(0);
  // The pickup facts show the chosen time in place of "Ready in".
  await expect(page.locator("dl").filter({ hasText: "Pickup at" })).toContainText(label);
  await expect(page.getByRole("heading", { name: "Pickup (complete)" })).toBeVisible();
});

test("Schedule pressed while the page is still loading opens the picker, and a second press closes it", async ({
  page,
}) => {
  await addSoboloAndCheckout(page);
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      [...document.querySelectorAll("label")].find((l) => l.textContent?.trim() === "Schedule")?.click();
    });
  });
  await page.reload();
  const picker = page.getByRole("dialog", { name: "Schedule pickup" });
  await expect(picker).toBeVisible();
  await page.getByText("Schedule", { exact: true }).click();
  await expect(picker).toHaveCount(0);
  await page.getByText("Schedule", { exact: true }).click();
  await expect(picker).toBeVisible();
});

test("an order sent before the page is ready comes back with everything that was entered", async ({
  page,
  browser,
}) => {
  await addSoboloAndCheckout(page);
  // Without scripts the form is the plain page post that a press before the page is ready makes.
  const early = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const plain = await early.newPage();
  await plain.goto(`${origin(null)}/checkout`);
  await plain.getByLabel("First name").fill("Ama");
  await plain.getByLabel("Last name").fill("Mensah");
  await plain.getByLabel("Phone").fill("713 555 01");
  await plain.getByLabel("Email").fill("ama.early@example.test");
  await place(plain).click();
  await expect(plain.getByText("Enter a valid phone number.")).toBeVisible();
  await expect(plain.getByLabel("First name")).toHaveValue("Ama");
  await expect(plain.getByLabel("Last name")).toHaveValue("Mensah");
  await expect(plain.getByLabel("Phone")).toHaveValue("713 555 01");
  await expect(plain.getByLabel("Email")).toHaveValue("ama.early@example.test");

  if (await plain.getByRole("radio", { name: "ASAP" }).isEnabled()) {
    // Schedule without a time asks for one; it never goes out as ASAP.
    await plain.getByLabel("Phone").fill("(713) 555-0146");
    await plain.getByRole("radio", { name: "Schedule" }).check();
    await place(plain).click();
    await expect(plain.getByText("Choose a pickup time.")).toBeVisible();
    await expect(plain.getByRole("radio", { name: "Schedule" })).toBeChecked();
    await expect(plain.getByLabel("Phone")).toHaveValue("(713) 555-0146");
  } else {
    // Near closing time and after it ASAP is not offered: the first open time is already chosen.
    await expect(plain.getByRole("radio", { name: "Schedule" })).toBeChecked();
    await expect(plain.locator('input[name="when"]')).not.toHaveValue("asap");
  }
  await early.close();
});

test("another browser cannot open a guest's order page", async ({ page, browser }) => {
  await addSoboloAndCheckout(page);
  await page.getByLabel("First name").fill("Kofi");
  await page.getByLabel("Last name").fill("Guest");
  await page.getByLabel("Phone").fill("713 555 0143");
  ordered.push("kofi.guest@example.test");
  await page.getByLabel("Email").fill("kofi.guest@example.test");
  await place(page).click();
  await expect(page).toHaveURL(/\/orders\//, { timeout: 20_000 });

  const other = await browser.newContext();
  const response = await (await other.newPage()).goto(page.url());
  expect(response?.status()).toBe(404);
  await other.close();
});

test("a signed-in customer: a changed total must be confirmed, and a double submit makes one order", async ({
  page,
}) => {
  const email = `buyer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  ordered.push(email);
  await page.goto(`${origin("kitchen")}/sign-up`);
  await page.getByLabel("First name").fill("Efua");
  await page.getByLabel("Last name").fill("Buyer");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill("customer-pass-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(`${origin("kitchen")}/account`);
  await expect(page.getByText("No orders yet.")).toBeVisible();

  await addSoboloAndCheckout(page);
  await expect(page.getByText("Signed in as Efua Buyer")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByLabel("Phone").fill("(713) 555-0144");

  // A tampered total is not trusted: the server's total is shown for confirmation (FR-C-19).
  await page.locator('input[name="expectedTotal"]').evaluate((input: HTMLInputElement) => (input.value = "1"));
  await page.locator("#checkout-form").evaluate((form: HTMLFormElement) => form.requestSubmit());
  const dialog = page.getByRole("dialog", { name: "Prices changed" });
  await expect(dialog).toContainText("Your total is now $4.87");
  await dialog.getByRole("button", { name: "Place Order" }).click();
  await expect(page).toHaveURL(/\/orders\/MK-/, { timeout: 20_000 });

  // Two submits with one idempotency key, as a double click or a retry sends them: one order (FR-C-18).
  await addSoboloAndCheckout(page);
  await page.getByLabel("Phone").fill("(713) 555-0144");
  await page.locator("#checkout-form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page).toHaveURL(/\/orders\/MK-/, { timeout: 20_000 });

  await page.goto(`${origin("kitchen")}/account`);
  const orders = page.getByRole("region", { name: "Recent orders" }).getByRole("listitem");
  await expect(orders).toHaveCount(2);
  await expect(orders.first()).toContainText("Chilled Sobolo");
  await expect(orders.first()).toContainText("$4.87");
});

test("an option switched off after checkout opens: the line is named, and the cart can take it out (MAK-007, MAK-015, MAK-066)", async ({
  page,
}) => {
  test.skip(!IS_LOCAL, "switches a seeded option off in the local database");
  // Jollof Rice (seed) with a protein and the Salad side, and a second Jollof without the side.
  const jollof = {
    offeringId: "00000000-0000-4000-8000-0000000d0001",
    variantId: "00000000-0000-4000-8000-0000000c0011",
  };
  const { rows } = await sql(
    `select g.name as grp, o.id, o.name from public.modifier_options o
     join public.modifier_groups g on g.id = o.group_id
     join public.offering_modifier_groups m on m.group_id = g.id
     where m.offering_id = $1 and o.is_available and (g.name = 'Protein' or o.name = 'Salad')
     order by g.name, o.name`,
    [jollof.offeringId],
  );
  const protein = rows.find((r) => r.grp === "Protein");
  const salad = rows.find((r) => r.name === "Salad");
  test.skip(!protein || !salad, "the seeded Jollof options are not there");
  const setSalad = (on: boolean) =>
    sql("update public.modifier_options set is_available = $2 where id = $1", [salad.id, on]);
  const add = (modifierIds: string[]) =>
    page.evaluate(
      async (body) =>
        (
          await fetch("/api/cart", {
            method: "POST",
            headers: { "content-type": "application/json", "x-makola-client": "web" },
            body: JSON.stringify(body),
          })
        ).status,
      { action: "add", ...jollof, quantity: 1, modifierIds },
    );

  await page.goto(`${origin("kitchen")}/`);
  expect(await add([protein.id, salad.id])).toBe(200);
  expect(await add([protein.id])).toBe(200);

  try {
    await page.goto(`${origin(null)}/checkout`);
    await checkoutReady(page);
    await page.getByLabel("First name").fill("Kofi");
    await page.getByLabel("Last name").fill("Option");
    await page.getByLabel("Phone").fill("(713) 555-0145");
    await page.getByLabel("Email").fill("kofi.option@example.test");
    ordered.push("kofi.option@example.test");

    // Staff switch the side off while the customer is on the page.
    await setSalad(false);
    await place(page).click();
    const dialog = page.getByRole("dialog", { name: "Your order changed" });
    await expect(dialog).toContainText(`Jollof Rice · Regular · ${protein.name} · Salad can't be ordered right now`);
    // Nothing was placed: the customer decides first.
    const placed = await sql(
      "select count(*)::int as n from public.orders where contact_email = $1 and placed_at >= $2",
      ["kofi.option@example.test", testStarted],
    );
    expect(placed.rows[0].n).toBe(0);
    // A switched-off option cannot be added again either.
    expect(await add([protein.id, salad.id])).toBe(422);

    await dialog.getByRole("button", { name: "Review Order" }).click();
    await expect(page.getByText(/Salad can.t be ordered right now and was left out/)).toBeVisible();

    // The cart names the line and takes it out.
    await page.getByTestId("cart-button").first().click();
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await expect(cart.getByRole("status")).toContainText("Salad is sold out.");
    await cart.getByRole("button", { name: /^Remove Jollof Rice from the cart/ }).click();
    await expect(cart.getByRole("status")).toHaveCount(0);
    await expect((await page.request.get(`${origin("kitchen")}/api/cart`)).json()).resolves.toMatchObject({
      count: 1,
      unavailable: [],
    });
  } finally {
    await setSalad(true);
  }
});

test("a pickup time the kitchen does not offer is refused, and the times are read again (MAK-009)", async ({
  page,
}) => {
  test.skip(!IS_LOCAL, "reads the offered times from the local database");
  await addSoboloAndCheckout(page);
  await page.getByLabel("First name").fill("Yaa");
  await page.getByLabel("Last name").fill("Slot");
  await page.getByLabel("Phone").fill("(713) 555-0146");
  await page.getByLabel("Email").fill("yaa.slot@example.test");
  ordered.push("yaa.slot@example.test");

  // Seven minutes after the first slot offered: between slots, as a changed form field would send.
  const { rows } = await sql("select (api.pickup_times('kitchen', 3) -> 'slots' ->> 0)::timestamptz as at");
  const between = new Date(new Date(rows[0].at).getTime() + 7 * 60_000).toISOString();
  await page.locator('input[name="when"]').evaluate((input: HTMLInputElement, at) => (input.value = at), between);
  await page.locator("#checkout-form").evaluate((form: HTMLFormElement) => form.requestSubmit());

  await expect(page.getByText("That pickup time is no longer offered. Choose another.")).toBeVisible();
  const placed = await sql(
    "select count(*)::int as n from public.orders where contact_email = $1 and placed_at >= $2",
    ["yaa.slot@example.test", testStarted],
  );
  expect(placed.rows[0].n).toBe(0);
  // What was typed is kept.
  await expect(page.getByLabel("First name")).toHaveValue("Yaa");
});
