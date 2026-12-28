import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { IS_LOCAL, origin } from "./env";
import { expectInCart } from "./cart-helpers";
import { cancelOpenOrders, notYetAccepted } from "./order-helpers";

/**
 * The joint checkout on the main site (roadmap M5.3; ADR-057, ADR-083, ADR-085): dishes and
 * groceries in one order, with one payment and one part per division.
 */

// One at a time: the last test switches the Store's online ordering off for a moment.
test.describe.configure({ mode: "serial" });

const main = origin(null);
const run = Date.now().toString().slice(-4);
const started = new Date();

/**
 * The Kitchen applies the hash in the browser, so the pressed category says the page listens
 * to taps. The Store has a page per category (ADR-101), where a card adds in one press.
 */
async function add(page: Page, app: "kitchen" | "store", slug: string, category: string, item: string, count: number) {
  if (app === "store") {
    await page.goto(`${origin("store")}/category/${slug}`);
    await live(page);
    await page.getByRole("button", { name: `Add to cart, ${item}` }).click();
    // `count` is the whole cart's, as the header's cart says it.
    await expect(page.getByRole("banner").getByTestId("cart-button")).toHaveAccessibleName(
      new RegExp(`, ${count} items?$`),
      { timeout: 15_000 },
    );
    // A Store add opens the cart (owner, 2026-12-24): Continue shopping closes it.
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await cart.getByRole("button", { name: "Continue shopping" }).click();
    await expect(cart).toBeHidden();
    return;
  }
  await page.goto(`${origin(app)}/#${slug}`);
  await expect(page.getByRole("button", { name: category, exact: true }).first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: `Add ${item}` }).click();
  await expectInCart(page, count);
}

/** The cart in the bar is read in the browser, so its count says the page listens to taps. */
const live = (page: Page) => expect(page.getByTestId("cart-button")).toHaveAccessibleName(/\d items?$/);

/** The Store's frame keeps its cart in the header's panel, which leads to the checkout. */
async function checkout(page: Page) {
  await page.getByRole("banner").getByTestId("cart-button").click();
  await page.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" }).click();
}

async function placeOrder(page: Page, who: string): Promise<string> {
  await live(page);
  await page.getByLabel("First name").fill(who);
  await page.getByLabel("Last name").fill("Joint");
  await page.getByLabel("Phone").fill(`(713) 556-${run}`);
  await page.getByLabel("Email").fill(`${who.toLowerCase()}-${run}@example.test`);
  await page.getByRole("button", { name: /^Place Order/ }).click();
  await expect(page).toHaveURL(new RegExp(`^${main}/orders/MK-\\d{6}-\\d+\\?placed=1$`), { timeout: 20_000 });
  return new URL(page.url()).pathname.split("/")[2]!;
}

const facts = async (ref: string) =>
  (
    await sql(
      `select o.origin_app, o.total_cents::int as total,
              (select array_agg(d.code order by d.code) from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id where g.order_id = o.id) as parts,
              (select array_agg(p.amount_cents::int) from public.payments p where p.order_id = o.id) as payments
       from public.orders o where o.order_ref = $1`,
      [ref],
    )
  ).rows[0];

// Guest orders from this machine count against one address's limit (ADR-130); start each run afresh.
test.beforeAll(async () => {
  if (IS_LOCAL) await resetThrottling();
});

// The run's open orders are cancelled the staff's way: stock comes back, the Dashboard's figures do not climb.
test.afterAll(async () => {
  if (IS_LOCAL)
    await cancelOpenOrders("o.contact_email like $1 and o.placed_at >= $2", [`%-${run}@example.test`, started]);
});

test("dishes and groceries make one order, one payment and two parts", async ({ page }) => {
  await add(page, "kitchen", "drinks", "Drinks", "Chilled Sobolo", 1);
  await add(page, "store", "snacks", "Snacks", "Peace Chin Chin", 2);
  await checkout(page);
  await expect(page).toHaveURL(`${main}/checkout`);
  const items = page.getByRole("region", { name: /^Your order/ });
  await expect(items.getByRole("heading", { level: 3 })).toHaveText([/^Kitchen/, /^Groceries/]);
  await expect(items).toContainText("Chilled Sobolo");
  await expect(items).toContainText("Peace Chin Chin");
  await live(page);

  // A change in the cart panel prices the page again and keeps what was typed.
  await page.getByLabel("First name").fill("Esi");
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(async () => {
    await page.getByRole("button", { name: "Edit" }).click({ timeout: 1_000 });
    await expect(cart).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await cart.getByRole("button", { name: "Add one Peace Chin Chin" }).click();
  await expect(cart).toContainText("$7.98");
  await cart.getByRole("button", { name: "Close cart" }).click();
  // The panel slides away before it closes, and the page behind it takes no typing until then.
  await expect(cart).toBeHidden();
  await expect(page.getByRole("region", { name: "Order summary" })).toContainText("$12.48");
  await expect(page.getByLabel("First name")).toHaveValue("Esi");

  const ref = await placeOrder(page, "Esi");
  await expect(page.getByRole("list", { name: "Kitchen progress" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Groceries progress" })).toContainText("Packing");
  const order = await facts(ref);
  expect(order).toMatchObject({ origin_app: "landing", parts: ["kitchen", "store"], payments: [order.total] });
  await expect((await page.request.get(`${main}/api/cart`)).json()).resolves.toMatchObject({ count: 0 });

  // An order page's old address on either site leads here.
  if (IS_LOCAL) await notYetAccepted(ref);
  await page.goto(`${origin("kitchen")}/orders/${ref}`);
  await expect(page).toHaveURL(`${main}/orders/${ref}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByText("This order was cancelled. Nothing is owed.")).toBeVisible();
});

test("details typed before the page is live are kept", async ({ page }) => {
  await add(page, "store", "snacks", "Snacks", "Peace Chin Chin", 1);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${main}/checkout`, { waitUntil: "commit" });
  await page.getByLabel("First name").fill("Akua");
  release();
  await live(page);
  await page.getByLabel("Last name").fill("Joint");
  await expect(page.getByLabel("First name")).toHaveValue("Akua");
});

test("groceries alone are an order with one part", async ({ page }) => {
  await add(page, "store", "snacks", "Snacks", "Peace Chin Chin", 1);
  await checkout(page);
  await expect(page).toHaveURL(`${main}/checkout`);
  await expect(page.getByRole("region", { name: /^Your order/ }).getByRole("heading", { level: 3 })).toHaveCount(0);
  const ref = await placeOrder(page, "Yaa");
  expect(await facts(ref)).toMatchObject({ origin_app: "landing", parts: ["store"] });
  await expect(page.getByText("Packing", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByText("This order was cancelled. Nothing is owed.")).toBeVisible();
});

test("the old checkout, order and tracking addresses lead to the main site", async ({ request }) => {
  for (const app of ["kitchen", "store"] as const) {
    for (const path of ["/checkout", "/orders/MK-000000-1?placed=1", "/orders/MK-000000-1/pay", "/track/abc"]) {
      const response = await request.get(`${origin(app)}${path}`, { maxRedirects: 0 });
      expect([response.status(), response.headers().location], `${app}${path}`).toEqual([307, `${main}${path}`]);
    }
  }
});

test("while the Store takes no online orders, its items stay in the cart", async ({ page }) => {
  test.skip(!IS_LOCAL, "Changes the Store's settings");
  await add(page, "kitchen", "drinks", "Drinks", "Chilled Sobolo", 1);
  await add(page, "store", "snacks", "Snacks", "Peace Chin Chin", 2);
  const online = (on: boolean) =>
    sql(
      `update public.division_locations set online_ordering_enabled = $1
       where division_id = (select id from public.divisions where code = 'store')`,
      [on],
    );
  await online(false);
  try {
    await page.goto(`${main}/checkout`);
    const items = page.getByRole("region", { name: /^Your order/ });
    await expect(items).toContainText("Groceries can't be ordered online right now.");
    await expect(items).not.toContainText("Peace Chin Chin");
    const ref = await placeOrder(page, "Abla");
    expect(await facts(ref)).toMatchObject({ parts: ["kitchen"] });
    await notYetAccepted(ref);
    await page.reload();
    await page.getByRole("button", { name: "Cancel order" }).click();
    await expect(page.getByText("This order was cancelled. Nothing is owed.")).toBeVisible();
  } finally {
    await online(true);
  }
  // Back on: the groceries are still there, and only they.
  const cart = await (await page.request.get(`${main}/api/cart`)).json();
  expect(cart).toMatchObject({ count: 1, groups: [{ division: "store" }] });
});
