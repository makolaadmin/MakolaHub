import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Finance → Payouts (ADR-113), the admin's only. An admin of the spec's own (`e2e-finance`,
 * made once and kept) enrols two-step sign-in, so the owner's `admin` and the seeded managers'
 * authenticators are never touched. It records a cash deposit against what the till took,
 * is refused a second one over the same days, filters by way of paying, and voids the deposit, so the
 * shop's own amounts are as they were. Kitchen staff do not reach the page.
 *
 * Refunds (ADR-114): on an order of its own (a $12.00 cash sale on the business day 2020-01-01,
 * paid now), it gives the whole $12.00 back at the counter with the authenticator code, so the
 * day's cash nets to nothing, and finds it in the list. The sale and its refund are removed
 * after the run, so today's real figures are left as they were.
 *
 * Transactions (ADR-116): today's ledger has that sale and its refund; the cards add up to the
 * database's own sums; a card filters by type; a range is kept in the address; the CSV has them.
 */

test.describe.configure({ mode: "serial" });

const USER = "e2e-finance";
const AUTH_ID = "00000000-0000-4000-8000-0000000e5a01";
const STAFF_ID = "00000000-0000-4000-8000-0000000e5b01";
const run = Date.now().toString(36).toUpperCase();
const reference = `E2E-${run}`;
const admin = (p: string) => `${origin("admin")}${p}`;
const dollars = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

let page: Page;
let secret = "";
let takenToday = 0;
// The spec's own order: a unique number on a day long gone.
const daily = 100000 + (Date.now() % 900000);
const orderRef = `MK-200101-${daily}`;
const ORDER_ID = `00000000-0000-4000-8000-${daily.toString().padStart(12, "0")}`;

/** The admin of this spec, made the way the dev seed makes its staff. */
async function ensureAdmin() {
  await sql(
    `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
       email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token,
       reauthentication_token)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       $2 || '@staff-login.localtest.me', extensions.crypt('makola-dev-password', extensions.gen_salt('bf', 10)), now(),
       '{"provider":"email","providers":["email"],"account_type":"staff"}', '{}', now(), now(), '', '', '', '', '', '', '', '')
     on conflict (id) do nothing`,
    [AUTH_ID, STAFF_ID],
  );
  await sql(
    `insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
     select gen_random_uuid(), $1::uuid, $1::text,
            jsonb_build_object('sub', $1::text, 'email', $2 || '@staff-login.localtest.me', 'email_verified', true),
            'email', now(), now(), now()
     where not exists (select 1 from auth.identities where user_id = $1::uuid)`,
    [AUTH_ID, STAFF_ID],
  );
  await sql(
    `insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
     values ($1, $2, $3, 'Finance Tester', 'active', false) on conflict (id) do nothing`,
    [STAFF_ID, AUTH_ID, USER],
  );
  await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select $1, r.id from public.roles r
     where r.key = 'platform_admin'
       and not exists (select 1 from public.staff_role_assignments a
                       where a.staff_member_id = $1 and a.role_id = r.id and a.revoked_at is null)`,
    [STAFF_ID],
  );
  await sql("delete from auth.mfa_factors where user_id = $1", [AUTH_ID]);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureAdmin();
  page = await browser.newPage();
  await signInStaff(page, "admin", USER, "/payouts");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/payouts"));
});

test.afterAll(async () => {
  // Whatever a failed run left behind is voided, so the shop's amounts stay true.
  await sql(
    `update public.bank_deposits set voided_at = now(), voided_by = $1, void_reason = 'E2E run cleanup'
     where reference like 'E2E-%' and voided_at is null`,
    [STAFF_ID],
  );
  // The refunds spec's sale and its refund moved money today (payments and refunds keep the
  // moment they happened), so they come out again, with anything a failed run left: today's
  // Transactions and Overview show only the shop's own money. Money rows refuse deletes, so the
  // triggers are off for this test data only.
  await sql(`begin;
    set local session_replication_role = replica;
    create temp table e2e_orders on commit drop as
      select o.id from public.orders o
      where o.order_ref like 'MK-200101-%' and o.assisted_by_staff_id = '${STAFF_ID}'
        and not exists (select 1 from public.fulfillment_groups g where g.order_id = o.id);
    delete from private.refund_attempts a using public.refunds r
      where a.refund_id = r.id and r.order_id in (select id from e2e_orders);
    delete from private.card_payment_checks c using public.payments p
      where c.payment_id = p.id and p.order_id in (select id from e2e_orders);
    delete from public.reward_ledger where order_id in (select id from e2e_orders);
    delete from public.payment_events where order_id in (select id from e2e_orders);
    delete from public.order_events where order_id in (select id from e2e_orders);
    delete from public.notification_outbox where order_id in (select id from e2e_orders);
    delete from public.order_savings where order_id in (select id from e2e_orders);
    delete from public.refunds where order_id in (select id from e2e_orders);
    delete from public.payments where order_id in (select id from e2e_orders);
    delete from public.orders where id in (select id from e2e_orders);
    -- The run's deposits are voided above; they come out too, so Payouts lists only real ones.
    delete from public.bank_deposits where reference like 'E2E-%' and recorded_by = '${STAFF_ID}';
    commit;`);
  await page.close();
});

test("Payouts opens from the sidebar, for the admin", async () => {
  await expect(page.getByRole("heading", { level: 1, name: "Payouts" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link", { name: "Payouts" })).toHaveAttribute("href", "/payouts");
});

test("a cash deposit is set against what the till took on its days", async () => {
  await page.getByRole("button", { name: "Record deposit" }).click();
  const panel = page.getByRole("dialog", { name: "Record deposit" });
  await panel.getByLabel("Way of paying").selectOption("cash");
  const taken = panel.getByRole("status");
  await expect(taken).toHaveText(/^Taken \$[\d,]+\.\d\d$/);
  const expected = Math.round(Number((await taken.textContent())!.replace(/[^\d.]/g, "")) * 100);
  // Five dollars over what was taken, so the difference shows.
  await panel.getByLabel("Amount").fill(((expected + 500) / 100).toFixed(2));
  await expect(panel.getByText("$5.00 over")).toBeVisible();
  await panel.getByLabel("Reference").fill(reference);
  await panel.getByRole("button", { name: "Record deposit" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText(`Cash deposit of ${dollars(expected + 500)} recorded.`)).toBeVisible();

  const row = page.getByRole("table", { name: "Deposits" }).getByRole("row").filter({ hasText: reference });
  await expect(row).toContainText("+$5.00");
  const saved = await sql(
    `select d.id, d.amount_cents::int as amount, private.takings(d.location_id, d.method, d.covers_from, d.covers_to)::int as taken,
            (select count(*)::int from public.audit_logs a where a.action = 'finance.deposit_recorded' and a.entity_id = d.id) as audited
     from public.bank_deposits d where d.reference = $1`,
    [reference],
  );
  expect(saved.rows).toHaveLength(1);
  expect(saved.rows[0]).toMatchObject({ amount: expected + 500, taken: expected, audited: 1 });
});

test("days already deposited are refused", async () => {
  const days = await sql("select covers_from::text as from from public.bank_deposits where reference = $1", [
    reference,
  ]);
  const [y, m, d] = (days.rows[0].from as string).split("-");
  await page.getByRole("button", { name: "Record deposit" }).click();
  const panel = page.getByRole("dialog", { name: "Record deposit" });
  await panel.getByLabel("Way of paying").selectOption("cash");
  await expect(panel.getByRole("status")).toBeVisible();
  const from = panel.getByRole("combobox", { name: "From" });
  await from.fill(`${Number(m)}/${Number(d)}/${y}`);
  await from.press("Tab");
  await expect(panel.getByRole("status")).toContainText("already covers");
  await panel.getByLabel("Amount").fill("1.00");
  await panel.getByRole("button", { name: "Record deposit" }).click();
  await expect(panel.getByText(/^The deposit of .+ already covers/).last()).toBeVisible();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel).toHaveCount(0);
});

test("the way of paying filters the deposits; no cards here (ADR-117)", async () => {
  await expect(page.getByLabel("Overview")).toHaveCount(0);
  const way = page.getByRole("combobox", { name: "Way of paying" });
  await way.selectOption("cash");
  await expect(page).toHaveURL(/method=cash/);
  await expect(
    page.getByRole("table", { name: "Deposits" }).getByRole("row").filter({ hasText: reference }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/method=/);
  await expect(way).toHaveValue("");
});

test("a deposit is voided with a reason, never changed", async () => {
  const row = page.getByRole("table", { name: "Deposits" }).getByRole("row").filter({ hasText: reference });
  await row.getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Cash deposit" });
  await panel.getByRole("button", { name: "Void", exact: true }).click();
  await panel.getByRole("button", { name: "Void deposit" }).click();
  await expect(panel.getByText("Say why it is voided")).toBeVisible();
  await panel.getByLabel("Reason").fill("Recorded by the test");
  await panel.getByRole("button", { name: "Void deposit" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText("Deposit voided.")).toBeVisible();
  await expect(row).toContainText("Voided");
  const voided = await sql("select void_reason from public.bank_deposits where reference = $1", [reference]);
  expect(voided.rows[0].void_reason).toBe("Recorded by the test");
});

// ── Refunds ─────────────────────────────────────────────────────────────────────────────────
test("Refunds opens from the sidebar", async () => {
  await sql(`begin;
    set local session_replication_role = replica;
    insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                               channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                               assisted_by_staff_id)
    values ('${ORDER_ID}', '${orderRef}', '00000000-0000-4000-8000-000000000001', '2020-01-01', ${daily}, '${daily}',
            extensions.gen_random_bytes(32), 'pos', 'pos', 'completed', 'paid', 1200, 1200, now(), '${STAFF_ID}');
    insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, succeeded_at)
    values ('${ORDER_ID}', 'cash', 'succeeded', 1200, '${STAFF_ID}', now());
    commit;`);
  const nav = page.getByRole("navigation", { name: "Admin" });
  await nav.getByRole("link", { name: "Refunds" }).click();
  await expect(page).toHaveURL(admin("/refunds"));
  await expect(page.getByRole("heading", { level: 1, name: "Refunds" })).toBeVisible();
  // No cards here: the Overview holds them (ADR-117).
  await expect(page.getByLabel("Overview")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "State" })).toBeVisible();
});

test("money given back at the counter needs the order, the amount, a reason and the code", async () => {
  await page.getByRole("button", { name: "Record refund" }).click();
  const panel = page.getByRole("dialog", { name: "Record refund" });
  await panel.getByLabel("Order number").fill("MK-200101-0");
  await panel.getByRole("button", { name: "Find order" }).click();
  await expect(panel.getByText("There is no order MK-200101-0.")).toBeVisible();
  await panel.getByLabel("Order number").fill(orderRef.toLowerCase());
  await panel.getByRole("button", { name: "Find order" }).click();
  await expect(panel.getByText(`#${daily} · $12.00`)).toBeVisible();
  await expect(panel.getByText("Given back in cash")).toBeVisible();

  await panel.getByLabel("Amount").fill("12.01");
  await panel.getByRole("button", { name: "Record refund" }).click();
  await expect(panel.getByText("At most $12.00")).toBeVisible();
  await expect(panel.getByText("Say why it is given back")).toBeVisible();
  await expect(panel.getByText("Enter the 6-digit code")).toBeVisible();

  await panel.getByLabel("Amount").fill("12.00");
  await panel.getByLabel("Reason").fill("E2E: cold food");
  await panel.getByLabel("Authenticator code").fill(totp(secret));
  await panel.getByRole("button", { name: "Record refund" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText(`$12.00 given back in cash on #${daily}.`)).toBeVisible();

  const saved = await sql(
    `select r.provider, r.method::text, r.status::text, r.amount_cents::int as amount, o.payment_status::text as paid,
            private.order_due_cents(o.id)::int as due,
            (select count(*)::int from public.audit_logs a where a.action = 'finance.refund_recorded' and a.entity_id = r.id) as audited
     from public.refunds r join public.orders o on o.id = r.order_id where o.id = $1`,
    [ORDER_ID],
  );
  expect(saved.rows).toEqual([
    { provider: "counter", method: "cash", status: "succeeded", amount: 1200, paid: "refunded", due: 0, audited: 1 },
  ]);
});

test("the counter refund is in the list, filtered to the counter", async () => {
  await page.getByRole("combobox", { name: "Way" }).selectOption("counter");
  await expect(page).toHaveURL(/way=counter/);
  await expect(page.getByRole("combobox", { name: "Way" })).toHaveValue("counter");
  const row = page
    .getByRole("table", { name: "Refunds" })
    .getByRole("row")
    .filter({ hasText: `#${daily}` });
  await expect(row).toContainText("E2E: cold food");
  await expect(row).toContainText("Refunded");
  await row.getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Refund of $12.00" });
  // The spec's order has no parts, so no order page to link to; real orders link it.
  await expect(panel).toContainText(`#${daily}`);
  await expect(panel).toContainText("Finance Tester");
  await panel.getByText("Close", { exact: true }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/way=/);
});

// ── Transactions ────────────────────────────────────────────────────────────────────────────
test("today's transactions have the sale and its refund, and the totals add up", async () => {
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Transactions" }).click();
  await expect(page).toHaveURL(admin("/transactions"));
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  const rows = page
    .getByRole("table", { name: "Transactions" })
    .getByRole("row")
    .filter({ hasText: `#${daily}` });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Refund" })).toContainText("−$12.00");
  await expect(rows.filter({ hasText: "Payment" })).toContainText("$12.00");

  const sums = await sql(
    `with t as (select l.timezone, private.location_today(l.id) as today from public.locations l where l.id = $1)
     select (select coalesce(sum(p.amount_cents), 0)::int from public.payments p join public.orders o on o.id = p.order_id, t
             where o.location_id = $1 and p.status = 'succeeded' and p.method <> 'pay_at_pickup'
               and (p.succeeded_at at time zone t.timezone)::date = t.today) as taken,
            (select coalesce(sum(r.amount_cents), 0)::int from public.refunds r join public.orders o on o.id = r.order_id, t
             where o.location_id = $1 and r.status = 'succeeded'
               and (r.settled_at at time zone t.timezone)::date = t.today) as back`,
    ["00000000-0000-4000-8000-000000000001"],
  );
  // The page has no totals (owner request): the Overview's Net today is checked against these.
  takenToday = sums.rows[0].taken - sums.rows[0].back;
});

test("the type filters the list, and a range stays in the address", async () => {
  const type = page.getByRole("combobox", { name: "Type" });
  await type.selectOption("refund");
  await expect(page).toHaveURL(/type=refund/);
  await expect(
    page.getByRole("table", { name: "Transactions" }).getByRole("row").filter({ hasText: "Payment" }),
  ).toHaveCount(0);
  await type.selectOption("");
  await expect(page).not.toHaveURL(/type=/);

  await page.getByRole("combobox", { name: "Days" }).selectOption("7d");
  await expect(page).toHaveURL(/range=7d&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole("columnheader", { name: "When" })).toBeVisible();
  await page.getByRole("combobox", { name: "Days" }).selectOption("today");
  await expect(page).toHaveURL(admin("/transactions"));
});

test("the search finds an order by its number, and keeps the focus while typing", async () => {
  const box = page.getByRole("searchbox", { name: "Search transactions" });
  await box.fill(`#${daily}`);
  await expect(page).toHaveURL(new RegExp(`q=%23${daily}`));
  await expect(box).toBeFocused();
  const rows = page.getByRole("table", { name: "Transactions" }).getByRole("row");
  await expect(rows).toHaveCount(3); // the header, the payment, the refund
  await box.fill("no such thing at all");
  await expect(page.getByText('Nothing matches "no such thing at all" on these days')).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).toHaveURL(admin("/transactions"));
  await expect(box).toHaveValue("");
});

test("Export gives the ticked movements", async () => {
  await page.getByRole("checkbox", { name: "Select all shown" }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^makola-transactions-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await readFile((await file.path())!, "utf8");
  expect(text.split("\r\n")[0]).toBe("Date,Time,Order,Division,Type,Way,By,Amount,Reason,Reference");
  expect(text).toContain(`${orderRef},,Refund,Cash,Finance Tester,-12,E2E: cold food,`);
  expect(text).toContain(`${orderRef},,Payment,Cash,Finance Tester,12,,`);
});

// ── Overview ────────────────────────────────────────────────────────────────────────────────
test("the Overview's cards are the figures of the pages they open", async () => {
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(admin("/finance"));
  await expect(page.getByRole("heading", { level: 1, name: "Finance" })).toBeVisible();
  const cards = page.getByLabel("Overview");
  const today = cards.getByRole("link", { name: /^Net today/ });
  await expect(today).toContainText(dollars(takenToday));
  await expect(cards.getByRole("link", { name: /^Waiting for the bank/ })).toHaveAttribute("href", "/payouts");
  await expect(cards.getByRole("link", { name: /^Refunds to see to/ })).toHaveAttribute(
    "href",
    "/refunds?state=attention",
  );
  await expect(page.getByRole("heading", { name: "Net takings, last 14 days" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Latest deposits" })).toBeVisible();

  await today.click();
  await expect(page).toHaveURL(admin("/transactions"));
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
});

test("a way of paying opens the month's transactions of that way", async () => {
  await page.goto(admin("/finance"));
  const ways = page.getByRole("table", { name: /by way of paying/ });
  await ways.getByRole("link", { name: "Cash", exact: true }).click();
  await expect(page).toHaveURL(/\/transactions\?range=month&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}&method=cash/);
  await expect(page.getByRole("combobox", { name: "Way of paying" })).toHaveValue("cash");
});

test("Kitchen staff do not reach Finance", async ({ browser }) => {
  const staff = await browser.newPage();
  await signInStaff(staff, "admin", "kstaff", "/payouts");
  await expect(staff.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await expect(staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Payouts" })).toHaveCount(0);
  await staff.goto(admin("/refunds"));
  await expect(staff.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await staff.goto(admin("/transactions"));
  await expect(staff.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await staff.goto(admin("/finance"));
  await expect(staff.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await staff.close();
});
