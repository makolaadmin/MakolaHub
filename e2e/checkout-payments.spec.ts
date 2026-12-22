import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Online card payment in Stripe TEST mode (M3.6, ADR-074). Needs test keys in
 * .env.local, `pnpm payments:dev` (Vault secrets for the payments job) and a dev
 * server restarted after both; skipped otherwise. No Stripe CLI: the order page asks
 * Stripe directly, and the payments job runs from pg_cron for real.
 *
 * The Kitchen manager turns Card payment on in Admin → Ordering; then:
 * pay now → the order reaches the Kitchen only once paid; a declined card → retry;
 * an unpaid order expires through the scheduled job (defect B); a staff refund with
 * an authenticator code. Card payment is put back as it was.
 */

test.describe.configure({ mode: "serial" });

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const env = (() => {
  try {
    return readFileSync(fileURLToPath(new URL("../.env.local", import.meta.url)), "utf8");
  } catch {
    return "";
  }
})();
const read = (name: string) => process.env[name] ?? new RegExp(`^${name}=(.*)$`, "m").exec(env)?.[1]?.trim() ?? "";
const configured =
  /^(sk|rk)_test_/.test(read("STRIPE_SECRET_KEY")) &&
  read("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY").startsWith("pk_test_") &&
  read("STRIPE_WEBHOOK_SECRET").startsWith("whsec_");

test.skip(!configured, "Stripe test keys are not in .env.local (see docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §7.13)");

let manager: Page;
let secret = "";
let lastCode = "";
let saved: { card_payments_enabled: boolean; card_payment_minutes: number };
let paidRef = "";

/** A code from a new 30-second window: Supabase refuses a code used once already. */
async function freshCode(): Promise<string> {
  let code = totp(secret);
  while (code === lastCode) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    code = totp(secret);
  }
  lastCode = code;
  return code;
}

async function orderPayNow(page: Page, first: string): Promise<string> {
  await page.goto(`${origin("kitchen")}/#drinks`);
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expect(page.getByText("Order Cart (1)")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /^Checkout/ }).click();
  await expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible();
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill("Payer");
  await page.getByLabel("Phone").fill("(713) 555-0177");
  await page.getByLabel("Email").fill(`${first.toLowerCase()}.payer@example.test`);
  await page.getByRole("radio", { name: "Pay now" }).check();
  await page.getByRole("button", { name: /^Continue to payment/ }).click();
  await expect(page).toHaveURL(/\/orders\/MK-\d{6}-\d+\/pay$/, { timeout: 20_000 });
  return /\/orders\/(MK-\d{6}-\d+)\/pay$/.exec(page.url())![1]!;
}

const order = async (ref: string) =>
  (
    await sql(
      `select o.id, o.pay_online, o.paid_online_at, o.payment_status::text, o.status::text as order_status,
              g.id as group_id, g.status::text as group_status, g.hold_reason::text,
              p.status::text as pay_status, p.provider_state, p.provider_reference, p.card_brand, p.card_last4,
              (private.kds_board(g.division_location_id, null, null) -> 'groups') @> jsonb_build_array(jsonb_build_object('id', g.id)) as on_kds
       from public.orders o
       join public.fulfillment_groups g on g.order_id = o.id
       left join public.payments p on p.order_id = o.id and p.method = 'card_online'
       where o.order_ref = $1`,
      [ref],
    )
  ).rows[0] as Record<string, unknown>;

/** Types a card into Stripe's Payment Element (its fields live in Stripe's iframe). */
async function enterCard(page: Page, number: string) {
  const frame = page.frameLocator('iframe[title="Secure payment input frame"]').first();
  await frame.locator('input[name="number"]').fill(number);
  await frame.locator('input[name="expiry"]').fill("12 / 34");
  await frame.locator('input[name="cvc"]').fill("123");
  const zip = frame.locator('input[name="postalCode"]');
  if (await zip.isVisible().catch(() => false)) await zip.fill("77001");
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await resetThrottling();
  saved = (
    await sql("select card_payments_enabled, card_payment_minutes from public.division_locations where id = $1", [
      OUTLET,
    ])
  ).rows[0];
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
  manager = await browser.newPage();
  await signInStaff(manager, "admin", "kmanager", "/kitchen/ordering");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(await freshCode());
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/kitchen/ordering`);

  // Admin → Ordering → Card payment, as the manager would turn it on.
  const card = manager.getByRole("region", { name: "Card payment" });
  await expect(card.getByText("Test mode")).toBeVisible();
  const toggle = card.getByRole("switch", { name: "Pay now at checkout" });
  if (!(await toggle.isChecked())) await toggle.click();
  await card.getByLabel("Time to pay (min)").fill("10");
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByText("Ordering settings saved.")).toBeVisible();
  expect(
    (await sql("select card_payments_enabled from public.division_locations where id = $1", [OUTLET])).rows[0]
      .card_payments_enabled,
  ).toBe(true);
});

test.afterAll(async () => {
  await manager?.close();
  if (saved) {
    await sql(
      "update public.division_locations set card_payments_enabled = $2, card_payment_minutes = $3 where id = $1",
      [OUTLET, saved.card_payments_enabled, saved.card_payment_minutes],
    );
  }
});

test("pay now: the order reaches the Kitchen only once Stripe says it is paid", async ({ page }) => {
  test.setTimeout(120_000);
  const ref = await orderPayNow(page, "Efua");
  const before = await order(ref);
  expect(before).toMatchObject({
    pay_online: true,
    group_status: "held",
    hold_reason: "awaiting_payment",
    on_kds: false,
  });
  expect(before.payment_status).not.toBe("paid");

  await enterCard(page, "4242424242424242");
  await page.getByRole("button", { name: /^Pay \$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${ref}\\?placed=1$`), { timeout: 30_000 });
  await expect(page.getByText(/Visa •••• 4242/)).toBeVisible({ timeout: 15_000 });

  await expect.poll(async () => (await order(ref)).on_kds, { timeout: 20_000 }).toBe(true);
  const after = await order(ref);
  expect(after).toMatchObject({ payment_status: "paid", pay_status: "succeeded", card_last4: "4242" });
  expect(after.paid_online_at).not.toBeNull();
  expect(after.group_status).not.toBe("held");
  paidRef = ref;
});

test("a declined card can be retried on the same page", async ({ page }) => {
  test.setTimeout(120_000);
  const ref = await orderPayNow(page, "Kojo");
  await enterCard(page, "4000000000000002");
  await page.getByRole("button", { name: /^Pay \$/ }).click();
  await expect(page.getByText(/declined/i)).toBeVisible({ timeout: 30_000 });
  expect(await order(ref)).toMatchObject({ group_status: "held", on_kds: false });

  await enterCard(page, "4242424242424242");
  await page.getByRole("button", { name: /^Pay \$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${ref}\\?placed=1$`), { timeout: 30_000 });
  await expect.poll(async () => (await order(ref)).on_kds, { timeout: 20_000 }).toBe(true);
});

test("an unpaid order expires through the scheduled payments job (defect B)", async ({ page }) => {
  test.setTimeout(180_000);
  expect((await sql("select 1 from cron.job where jobname = 'payments_sweep' and active")).rowCount).toBe(1);
  const ref = await orderPayNow(page, "Yaw");
  await expect(page.getByRole("button", { name: /^Pay \$/ })).toBeVisible();
  await expect.poll(async () => (await order(ref)).provider_reference, { timeout: 15_000 }).not.toBeNull();

  // The time to pay runs out (moved back rather than waiting ten minutes); nothing
  // else is touched: pg_cron → the sweep route → Stripe → the database.
  await sql(`begin;
    set local session_replication_role = replica;
    update public.payments set expires_at = now() - interval '1 minute'
      where order_id = (select id from public.orders where order_ref = '${ref}') and method = 'card_online';
    update private.card_payment_checks set next_check_at = now()
      where payment_id = (select p.id from public.payments p join public.orders o on o.id = p.order_id
                          where o.order_ref = '${ref}' and p.method = 'card_online');
    commit;`);

  await expect
    .poll(async () => (await order(ref)).order_status, { timeout: 150_000, intervals: [5_000] })
    .toBe("cancelled");
  expect(await order(ref)).toMatchObject({ pay_status: "cancelled", provider_state: "canceled", on_kds: false });

  await page.goto(`${origin("kitchen")}/orders/${ref}`);
  await expect(page.getByText(/not paid in time|cancelled/i).first()).toBeVisible();
});

test("a Kitchen manager refunds a paid order with an authenticator code", async () => {
  test.setTimeout(120_000);
  test.skip(!paidRef, "needs the paid order from the first test");
  const { group_id: groupId, id: orderId } = await order(paidRef);
  await manager.goto(`${origin("admin")}/kitchen/orders/${groupId}`);
  const panel = manager.getByRole("region", { name: "Payment" });
  await expect(panel).toContainText(/Paid online · \$[\d.]+ · Visa •••• 4242/);
  await panel.getByRole("button", { name: "Refund" }).click();

  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Customer asked to cancel");
  await dialog.getByLabel("Authenticator code").fill(await freshCode());
  await dialog.getByRole("button", { name: "Refund" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  await expect
    .poll(
      async () =>
        (await sql("select status::text from public.refunds where order_id = $1 and kind = 'staff'", [orderId])).rows[0]
          ?.status,
      { timeout: 60_000 },
    )
    .toBe("succeeded");
  expect((await order(paidRef)).payment_status).toBe("refunded");
  expect(
    (
      await sql(
        "select 1 from public.audit_logs where action = 'payment.refund_requested' and (after ->> 'order_id') = $1",
        [orderId],
      )
    ).rowCount,
  ).toBe(1);
  await manager.reload();
  await expect(panel).toContainText("Refunded");
  await expect(panel.getByRole("button", { name: "Refund" })).toHaveCount(0);
});
