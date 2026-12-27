import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openAllDay, resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { checkoutFromCart, expectInCart } from "./cart-helpers";
import { phonePhoto, PICTURE, storedPictures } from "./picture-helpers";

/**
 * Promotions (M3.5, FR-M-10, FR-C-23, ADR-079). The Kitchen manager, with the
 * authenticator code, makes an offer on Chilled Sobolo, a $5 promo code and a menu
 * banner; the menu shows the banner and the offer; the website checkout takes the code
 * (it saves more than the offer). Kitchen staff see promotions read-only. Every row the
 * spec makes is deleted afterwards.
 */

test.describe.configure({ mode: "serial" });

const OUTLET = "00000000-0000-4000-8000-00000000a0c1";
const tag = Date.now().toString(36).toUpperCase().slice(-6);
const OFFER = `E2E deal ${tag}`;
const CODE = `E2E${tag}`;
const BANNER = `E2E banner ${tag}`;
const ADVERT = `E2E advert ${tag}`;
const ADVERT_ALT = `E2E pop-up ${tag}: Jollof Friday`;
let manager: Page;
let restore: (() => Promise<void>) | undefined;

const resetMfa = () =>
  sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );

async function cleanUp() {
  await sql("delete from public.offer_targets t using public.offers o where o.id = t.offer_id and o.label = $1", [
    OFFER,
  ]);
  await sql("delete from public.offers where label = $1", [OFFER]);
  await sql("delete from public.promo_codes where code = $1", [CODE]);
  await sql("delete from public.promo_banners where title = $1", [BANNER]);
  // The picture too: storage rows go only with the replica role (as receive-helpers does).
  await sql(
    `begin;
     set local session_replication_role = replica;
     delete from storage.objects where bucket_id = 'product-images'
       and name in (select wide_path from public.adverts where name = '${ADVERT}');
     commit;`,
  );
  await sql("delete from public.adverts where name = $1", [ADVERT]);
}

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  restore = await openAllDay([OUTLET]);
  await resetMfa();
  manager = await (await browser.newContext()).newPage();
  await signInStaff(manager, "admin", "kmanager", "/promotions");
  await expect(manager).toHaveURL(/\/mfa/);
  await manager.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await manager
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await manager.getByLabel("Authenticator code").fill(totp(secret));
  await manager.getByRole("button", { name: "Verify" }).click();
  await expect(manager).toHaveURL(`${origin("admin")}/promotions`);
});

test.afterAll(async () => {
  await manager?.context().close();
  await restore?.();
  await cleanUp();
  await resetMfa();
});

test("the manager makes an offer on one dish", async () => {
  await expect(manager.getByRole("heading", { level: 1, name: "Promotions" })).toBeVisible();
  const panel = manager.getByRole("dialog", { name: "New offer" });
  // Retried: a click before hydration is lost.
  await expect(async () => {
    await manager.getByRole("button", { name: "New offer" }).click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByLabel("Name").fill(OFFER);
  await panel.getByLabel("Percent off").fill("20");
  await panel.getByRole("radio", { name: "Dishes", exact: true }).click();
  const search = panel.getByRole("searchbox", { name: "Search dishes" });
  if (await search.count()) await search.fill("Sobolo");
  await panel.getByRole("checkbox", { name: "Chilled Sobolo" }).check();
  await panel.getByRole("button", { name: "Create offer" }).click();
  await expect(panel).toBeHidden();
  const row = manager.getByRole("row").filter({ hasText: OFFER });
  await expect(row).toContainText("20% off");
  await expect(row.getByRole("switch", { name: `${OFFER} on` })).toBeChecked();
});

test("the manager makes a $5 promo code and a menu banner", async () => {
  await manager.getByRole("radio", { name: /^Promo codes/ }).click();
  await manager.getByRole("button", { name: "New code" }).click();
  const codePanel = manager.getByRole("dialog", { name: "New promo code" });
  await codePanel.getByRole("textbox", { name: "Code", exact: true }).fill(CODE.toLowerCase());
  await codePanel.getByRole("radio", { name: "$ off" }).click();
  await codePanel.getByLabel("Amount off").fill("5");
  await codePanel.getByRole("button", { name: "Create code" }).click();
  await expect(codePanel).toBeHidden();
  await expect(manager.getByRole("row").filter({ hasText: CODE })).toContainText("$5.00 off");

  await manager.getByRole("radio", { name: /^Banners/ }).click();
  await manager.getByRole("button", { name: "New banner" }).click();
  const bannerPanel = manager.getByRole("dialog", { name: "New banner" });
  await bannerPanel.getByRole("textbox", { name: "Headline" }).fill(BANNER);
  await bannerPanel.getByRole("textbox", { name: "Text" }).fill("Cold drinks, all week.");
  await bannerPanel.getByRole("button", { name: "Create banner" }).click();
  await expect(bannerPanel).toBeHidden();
  await expect(manager.getByRole("row").filter({ hasText: BANNER })).toBeVisible();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await manager.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("a banner's photo leaves the storage when it is replaced or removed (ADR-148)", async () => {
  const photo = async (): Promise<string | null> =>
    (await sql("select image_path from public.promo_banners where title = $1", [BANNER])).rows[0].image_path;
  const save = async (change: (panel: Locator) => Promise<void>) => {
    await manager.getByRole("row").filter({ hasText: BANNER }).getByText(BANNER).click();
    const panel = manager.getByRole("dialog", { name: BANNER });
    await change(panel);
    await panel.getByRole("button", { name: "Save banner" }).click();
    await expect(panel).toBeHidden();
  };
  await save(async (panel) => panel.locator("input[type=file]").setInputFiles(await phonePhoto(manager)));
  const first = (await photo())!;
  expect(await storedPictures([first])).toEqual([first]);
  await save((panel) => panel.locator("input[type=file]").setInputFiles(PICTURE));
  const second = (await photo())!;
  expect(second).not.toBe(first);
  await expect.poll(() => storedPictures([first, second])).toEqual([second]);

  // A panel opened before a colleague replaced the photo keeps the new one, not the deleted one.
  const colleague = await manager.context().newPage();
  await colleague.goto(`${origin("admin")}/promotions?tab=banners`);
  const stale = colleague.getByRole("dialog", { name: BANNER });
  await expect(async () => {
    await colleague.getByRole("row").filter({ hasText: BANNER }).getByText(BANNER).click();
    await expect(stale).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await save((panel) => panel.locator("input[type=file]").setInputFiles(PICTURE));
  const third = (await photo())!;
  await stale.getByRole("textbox", { name: "Text" }).fill("Cold drinks, all month.");
  await stale.getByRole("button", { name: "Save banner" }).click();
  await expect(stale).toBeHidden();
  await colleague.close();
  expect(await photo()).toBe(third);
  expect(await storedPictures([first, second, third])).toEqual([third]);

  await manager.reload();
  await manager.getByRole("radio", { name: /^Banners/ }).click();
  await save((panel) => panel.getByRole("button", { name: "Remove photo" }).click());
  expect(await photo()).toBeNull();
  await expect.poll(() => storedPictures([first, second, third])).toEqual([]);
});

test("switching tabs moves nothing, and a problem shows under its field without growing the panel", async () => {
  // Each tab has one row now (from the tests above): the same places in all three.
  const places = () =>
    manager.evaluate(() =>
      [...document.querySelectorAll("#main header button, [role=radio], #promo-panel, #promo-panel th")].map((el) => {
        const { x, y, width } = el.getBoundingClientRect();
        return [x, y, width].map(Math.round);
      }),
    );
  await manager.getByRole("radio", { name: /^Offers/ }).click();
  const offers = await places();
  for (const name of [/^Promo codes/, /^Banners/]) {
    await manager.getByRole("radio", { name }).click();
    expect(await places()).toEqual(offers);
  }

  await manager.getByRole("radio", { name: /^Offers/ }).click();
  const panel = manager.getByRole("dialog", { name: "New offer" });
  // Retried: a click before hydration is lost.
  await expect(async () => {
    await manager.getByRole("button", { name: "New offer" }).click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const height = () => panel.locator("[data-panel-body]").evaluate((el) => el.scrollHeight);
  const before = await height();

  // The dates are Makola's own fields: a calendar and a list of times, or typed.
  const starts = panel.getByLabel(/^Starts/);
  const startTime = panel.getByRole("combobox", { name: "Start time" });
  const ends = panel.getByLabel(/^Ends/);
  const calendar = manager.getByRole("dialog", { name: /^[A-Z][a-z]+ \d{4}$/ });
  await expect(startTime).toBeDisabled();
  await starts.fill("1/5/2027");
  await expect(startTime).toHaveValue("12:00 AM");
  await startTime.click();
  await manager.getByRole("option", { name: "9:15 AM" }).click();
  await expect(startTime).toHaveValue("9:15 AM");
  await ends.click();
  await expect(calendar).toContainText("January 2027");
  // Not before the start; Escape closes the calendar, not the panel.
  await expect(calendar.getByRole("button", { name: /January 4, 2027/ })).toBeDisabled();
  await manager.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
  await expect(panel).toBeVisible();
  await ends.press("ArrowDown");
  await manager.keyboard.press("ArrowRight");
  await manager.keyboard.press("Enter");
  await expect(ends).toHaveValue("Jan 6, 2027");
  await expect(panel.getByRole("combobox", { name: "End time" })).toHaveValue("11:59 PM");
  // What cannot be read goes back to the last date.
  await ends.fill("someday");
  await ends.blur();
  await expect(ends).toHaveValue("Jan 6, 2027");
  expect(await height()).toBe(before);
  await panel.getByRole("button", { name: "Create offer" }).click();
  await expect(panel.getByText("Enter a name")).toBeVisible();
  await expect(panel.getByLabel("Name")).toBeFocused();
  expect(await height()).toBe(before);
  await panel.getByLabel("Name").fill("Lunch");
  await expect(panel.getByText("Enter a name")).toBeHidden();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel).toBeHidden();
});

// Rewards are one programme for the whole business (ADR-135): a manager of the Kitchen alone sees
// them; a manager of every division changes them.
const storeRole = (add: boolean) =>
  add
    ? sql(`insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
           select s.id, r.id, d.id, '00000000-0000-4000-8000-000000000001'
           from public.staff_members s, public.roles r, public.divisions d
           where s.username = 'kmanager' and r.key = 'division_manager' and d.code = 'store'
           on conflict do nothing`)
    : sql(`delete from public.staff_role_assignments a using public.staff_members s, public.divisions d
           where a.staff_member_id = s.id and a.division_id = d.id and s.username = 'kmanager' and d.code = 'store'`);

test("the rewards card says what the numbers give, and a problem moves nothing", async () => {
  await manager.goto(`${origin("admin")}/rewards`);
  const card = manager.getByRole("region", { name: "Rewards settings" });
  await expect(card).toBeVisible();
  await expect(manager.getByText("View only")).toBeVisible();
  await expect(card.getByLabel("Points per $1")).toHaveAttribute("readonly", "");

  await storeRole(true);
  try {
    await manager.reload();
    await expect(card).toBeVisible();
    await expect(manager.getByText("View only")).toBeHidden();
    const height = () => card.evaluate((el) => el.getBoundingClientRect().height);
    const before = await height();
    const rate = card.getByLabel("Points per $1");
    await expect(async () => {
      await rate.fill("0");
      await expect(card.getByText("From 1 to 100")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(await height()).toBe(before);
    await rate.fill("2");
    await expect(card.getByText(/^Spend \$.* off$/)).toBeVisible();
    const results = await new AxeBuilder({ page: manager }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations).toEqual([]);
    // Nothing is saved: the page is left as it was.
  } finally {
    await storeRole(false);
  }
});

test("the menu shows the banner and the offer, and checkout takes the code", async ({ page }) => {
  await page.goto(origin("kitchen"));
  const banners = page.getByRole("region", { name: "What's on" });
  await expect(banners).toContainText(BANNER);
  await expect(page.getByRole("region", { name: "Dishes" })).toContainText(OFFER);

  // A click after hydration: the category filter answers, then the dish is added.
  const drinks = page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Drinks" });
  await expect(async () => {
    await drinks.click();
    await expect(drinks).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(drinks).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("region", { name: "Dishes" }).getByRole("button", { name: "Add Chilled Sobolo" }).click();
  await expectInCart(page, 1);
  await checkoutFromCart(page);
  await expect(page.getByRole("heading", { name: "Checkout", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Your order/ })).toContainText(OFFER);

  // Retried: a click before hydration is lost.
  await expect(async () => {
    await page.getByRole("button", { name: "Add a promo code" }).click({ timeout: 1_000 });
    await expect(page.getByLabel("Promo code")).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await page.getByLabel("Promo code").fill(CODE.toLowerCase());
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText(`${CODE} applied`)).toBeVisible();
  await expect(page.getByText(`Code ${CODE}`)).toBeVisible();

  // With reduced motion nothing is mid-animation when axe reads the colours (as a11y.spec).
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("Kitchen staff see promotions read-only", async ({ browser }) => {
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff, "admin", "kstaff", "/promotions");
  await expect(staff.getByRole("heading", { level: 1, name: "Promotions" })).toBeVisible();
  await expect(staff.getByText("View only")).toBeVisible();
  await expect(staff.getByRole("button", { name: "New offer" })).toHaveCount(0);
  await expect(staff.getByRole("row").filter({ hasText: OFFER })).toBeVisible();
  await staff.context().close();
});

// Adverts (ADR-136). Last, and taken down at once: a live pop-up would greet every other
// test that opens the Kitchen menu.
test("a Kitchen manager puts a pop-up on the Kitchen menu, and a visitor sees it once", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  try {
    await manager.goto(`${origin("admin")}/promotions?tab=adverts`);
    const panel = manager.getByRole("dialog", { name: "New advert" });
    await expect(async () => {
      await manager.getByRole("button", { name: "New advert" }).click();
      await expect(panel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    // A Kitchen manager has one place to put it; the main site is the whole business's.
    await expect(panel.getByText("Shows on the Kitchen menu.")).toBeVisible();
    await panel.getByRole("button", { name: "Create advert" }).click();
    await expect(panel.getByText("Add a picture")).toBeVisible();
    await panel.getByLabel("Add the picture for wide screens").setInputFiles(await phonePhoto(manager));
    await panel.getByLabel("Name").fill(ADVERT);
    await panel.getByLabel("What it says").fill(ADVERT_ALT);
    if (process.env.MAKOLA_SHOTS) {
      await panel.locator("[data-panel-body]").evaluate((el) => el.scrollTo(0, 0));
      await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/advert-panel.png` });
    }
    await panel.getByRole("button", { name: "Create advert" }).click();
    await expect(manager.getByText(`${ADVERT} was created.`)).toBeVisible();
    await expect(manager.getByRole("row").filter({ hasText: ADVERT })).toContainText("Pop-up · Kitchen menu");
    if (process.env.MAKOLA_SHOTS) await manager.screenshot({ path: `${process.env.MAKOLA_SHOTS}/advert-list.png` });

    await visitor.goto(origin("kitchen"));
    const popup = visitor.getByRole("dialog", { name: ADVERT_ALT });
    await expect(popup).toBeVisible();
    await expect(popup.getByRole("img", { name: ADVERT_ALT })).toBeVisible();
    if (process.env.MAKOLA_SHOTS) {
      await visitor.waitForTimeout(400);
      await visitor.screenshot({ path: `${process.env.MAKOLA_SHOTS}/advert-popup.png` });
      await visitor.setViewportSize({ width: 390, height: 780 });
      await visitor.screenshot({ path: `${process.env.MAKOLA_SHOTS}/advert-popup-phone.png` });
    }
    await visitor.emulateMedia({ reducedMotion: "reduce" });
    const results = await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations).toEqual([]);
    await popup.getByRole("button", { name: "Close" }).click();
    await expect(popup).toBeHidden();
    // Once for each visitor: it does not come back.
    await visitor.reload();
    await expect(visitor.getByRole("region", { name: "Dishes" })).toBeVisible();
    await visitor.waitForTimeout(1_500);
    await expect(popup).toBeHidden();

    // A replaced picture leaves the storage; the new one stays (ADR-148).
    const wide = async (): Promise<string> =>
      (await sql("select wide_path from public.adverts where name = $1", [ADVERT])).rows[0].wide_path;
    const old = await wide();
    await manager.getByRole("row").filter({ hasText: ADVERT }).getByText(ADVERT).click();
    const edit = manager.getByRole("dialog", { name: ADVERT });
    await edit.getByLabel("Replace the picture for wide screens").setInputFiles(PICTURE);
    await edit.getByRole("button", { name: "Save advert" }).click();
    await expect(manager.getByText(`${ADVERT} was saved.`)).toBeVisible();
    const now = await wide();
    expect(now).not.toBe(old);
    expect(await storedPictures([old, now])).toEqual([now]);
  } finally {
    await visitor.context().close();
    await sql("update public.adverts set is_active = false where name = $1", [ADVERT]);
  }
});
