import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { trackStock } from "./receive-helpers";

/**
 * Inventory → Transfers (ADR-119) as the Store manager (`smanager`, two-step sign-in), who runs
 * the Kitchen too for this spec: water, which both count here, and a grocery the Kitchen does not
 * count move from the Store at once; the panel says which was added and which was used; Stock's
 * history lists them apart from waste; and undoing puts everything back. The spec's transfer and
 * its stock changes are removed. `MAKOLA_SHOTS=<folder>` saves pictures.
 */

test.describe.configure({ mode: "serial" });

const KITCHEN = "00000000-0000-4000-8000-00000000a0c1";
const STORE = "00000000-0000-4000-8000-00000000a0c2";
const NOTE = `Friday stew ${Date.now().toString(36)}`;
const shots = process.env.MAKOLA_SHOTS;
const admin = (path: string) => `${origin("admin")}${path}`;
let page: Page;
let since = "";
let role = "";
let restore: (() => Promise<void>) | undefined;
let before = "";

const forgetAuthenticator = () =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'smanager')",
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
/** Water at the Kitchen, water at the Store, Tom Brown at the Store. */
const counts = async () =>
  (
    await sql(
      `select string_agg(coalesce((
         select trim_scale(l.on_hand) from public.inventory_levels l
         join public.inventory_locations il on il.id = l.inventory_location_id
         join public.product_variants v on v.id = l.variant_id and v.is_default join public.products p on p.id = v.product_id
         where p.slug = w.item and il.division_location_id = w.outlet), 0)::text, '/' order by w.place) as n
       from (values (1, 'bottled-water', $1::uuid), (2, 'bottled-water', $2::uuid), (3, 'tom-brown', $2::uuid))
         w (place, item, outlet)`,
      [KITCHEN, STORE],
    )
  ).rows[0].n as string;
const row = () => page.getByRole("table", { name: "Transfers" }).getByRole("row").nth(1);

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await forgetAuthenticator();
  since = (await sql("select now()::text as at")).rows[0].at;
  restore = await trackStock("Bottled Water", KITCHEN);
  role = (
    await sql(
      `insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
       select s.id, r.id, d.id from public.staff_members s, public.roles r, public.divisions d
       where s.username = 'smanager' and r.key = 'division_manager' and d.code = 'kitchen' returning id`,
    )
  ).rows[0].id;
  // One of each came in at a price before, so what moves has a cost.
  await sql(
    `select private.apply_movement(il.id, v.id, 1, 'receipt', true, null, $1::text, x.cents::bigint)
     from (values ('bottled-water', 40), ('tom-brown', 525)) x (slug, cents)
     join public.products p on p.slug = x.slug
     join public.product_variants v on v.product_id = p.id and v.is_default
     join public.inventory_locations il on il.division_location_id = $2`,
    [NOTE, STORE],
  );
  before = await counts();
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.setDefaultTimeout(15_000);
});

test.afterAll(async () => {
  await page?.context().close();
  // Append-only rows go as db:clean-test removes test data: with triggers off, and the counts put right.
  await sql(`
    set local session_replication_role = replica;
    delete from public.stock_transfer_lines where transfer_id in (select id from public.stock_transfers where note = '${NOTE}');
    delete from public.stock_transfers where note = '${NOTE}';
    with gone as (
      delete from public.inventory_movements
      where created_at >= '${since}' and (note = '${NOTE}' or (reason in ('transfer_in', 'transfer_out')
        and actor_id = (select auth_user_id from public.staff_members where username = 'smanager')))
      returning inventory_location_id, variant_id, quantity),
    net as (select inventory_location_id, variant_id, sum(quantity) as quantity from gone group by 1, 2)
    update public.inventory_levels l set on_hand = l.on_hand - n.quantity
    from net n where l.inventory_location_id = n.inventory_location_id and l.variant_id = n.variant_id;
  `);
  await restore?.();
  if (role) await sql("delete from public.staff_role_assignments where id = $1", [role]);
  await forgetAuthenticator();
});

test("stock moves from the Store to the Kitchen", async () => {
  await signInStaff(page, "admin", "smanager", "/transfers");
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Transfers" })).toBeVisible();

  const panel = page.getByRole("dialog", { name: "New transfer" });
  // The page may not be listening yet.
  await expect(async () => {
    await page.getByRole("button", { name: "New transfer" }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByRole("radio", { name: "Store to Kitchen" }).click();
  const note = panel.getByLabel("Note");
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const at = await note.boundingBox();
  await panel.getByRole("button", { name: "Move stock" }).click();
  await expect(panel.getByText("Add what moves")).toBeVisible();
  // An error moves nothing.
  expect(await note.boundingBox()).toEqual(at);

  const finder = panel.getByRole("combobox", { name: "Add an item" });
  // Only what is counted can move.
  await finder.fill("Onions, sack");
  await expect(panel.getByText("Not in stock list")).toBeVisible();
  // By its whole name: other products are called Tom Brown too, some with a size after it.
  await finder.fill("evasda tom brown");
  await panel.getByRole("option", { name: "Evasda Tom Brown", exact: true }).click();
  await page.keyboard.type("9999");
  await finder.fill("bottled water");
  await finder.press("Enter");
  await page.keyboard.type("12");
  await note.fill(NOTE);
  await panel.getByRole("button", { name: "Move stock" }).click();
  await expect(panel.getByText(/^Only \d+$/)).toBeVisible();
  const brown = panel.getByRole("textbox", { name: "Quantity, Evasda Tom Brown" });
  await expect(brown).toBeFocused();
  await shot("transfer-form");
  await brown.fill("2");
  await axe();
  await panel.getByRole("button", { name: "Move stock" }).click();

  await expect(page.getByText("Moved to the Kitchen.")).toBeVisible();
  await expect(panel).toHaveCount(0);
  await expect(row()).toContainText("Evasda Tom Brown and 1 more");
  await expect(row()).toContainText("Store to Kitchen");
  // 12 at $0.40 and 2 at $5.25.
  await expect(row()).toContainText("$15.30");
  const [kitchen, water, tom] = before.split("/").map(Number) as [number, number, number];
  expect(await counts()).toBe([kitchen + 12, water - 12, tom - 2].join("/"));
  await shot("transfers");
});

test("it opens, and Stock's history lists it apart from waste", async () => {
  await row().getByRole("button").click();
  const panel = page.getByRole("dialog", { name: "Store to Kitchen" });
  const items = panel.getByRole("list", { name: "Items moved" });
  await expect(items.getByRole("listitem").filter({ hasText: "Evasda Tom Brown" })).toContainText(
    "Used by the Kitchen",
  );
  await expect(items.getByRole("listitem").filter({ hasText: "Bottled Water" })).toContainText("Added to the Kitchen");
  await expect(panel).toContainText(NOTE);
  await expect(panel.getByText("$15.30")).toBeVisible();
  await shot("transfer");
  await axe();
  await panel.getByRole("button", { name: "Done" }).click();

  // Found by an item that is not its first.
  await page.getByRole("searchbox", { name: "Search transfers" }).fill("bottled");
  await expect(page).toHaveURL(admin("/transfers?q=bottled"));
  await expect(row()).toContainText("Evasda Tom Brown and 1 more");
  await page.getByRole("combobox", { name: "Direction" }).selectOption("kitchen");
  await expect(page.getByRole("button", { name: "Evasda Tom Brown and 1 more" })).toHaveCount(0);

  await page.goto(admin("/stock?show=store&history=transfers"));
  const change = page.getByRole("dialog", { name: "Stock history" }).getByRole("row").filter({ hasText: NOTE });
  await expect(change).toHaveCount(2);
  await expect(change.filter({ hasText: "Bottled Water" })).toContainText("To the Kitchen");
  await expect(change.filter({ hasText: "Bottled Water" })).toContainText("−12");
  await shot("transfer-history");
});

test("undoing it puts everything back; on a phone it fits", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(admin("/transfers"));
  await expect(row()).toContainText("Evasda Tom Brown and 1 more");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const panel = page.getByRole("dialog", { name: "Store to Kitchen" });
  await expect(async () => {
    await row().getByRole("button").click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await shot("transfer-phone");
  await panel.getByRole("button", { name: "Undo" }).click();
  const ask = page.getByRole("dialog", { name: "Undo this transfer?" });
  await expect(ask).toContainText("Everything goes back to the Store, and comes off the Kitchen's stock.");
  await ask.getByRole("button", { name: "Back" }).click();
  await panel.getByRole("button", { name: "Undo" }).click();
  await ask.getByRole("button", { name: "Undo transfer" }).click();
  await expect(page.getByText("Transfer undone. The stock is back.")).toBeVisible();
  await expect(row()).toContainText("Undone");
  expect(await counts()).toBe(before);
  await shot("transfers-phone");
  await row().getByRole("button").click();
  await expect(panel).toContainText("The stock went back.");
  await expect(panel.getByRole("button", { name: "Undo" })).toHaveCount(0);
});
