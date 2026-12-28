import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";
import { PICTURE, storedPictures } from "./picture-helpers";

/**
 * Kitchen products in Makola Admin (M2.2: FR-M-01, FR-M-02, FR-M-07). Uses the
 * demo `gmanager` (Kitchen and Store manager, MFA), which only this spec and
 * kds.spec (its own project, run after this one) sign in
 * as, so its authenticator can be reset here without racing the auth tests.
 */

test.describe.configure({ mode: "serial" });

/** Clicks Export and reads the file it gives: its name and its lines. */
async function exported(on: Page) {
  const download = on.waitForEvent("download");
  await on.getByRole("button", { name: "Export as CSV" }).click();
  const file = await download;
  const text = await readFile((await file.path())!, "utf8");
  return {
    name: file.suggestedFilename(),
    lines: text
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n"),
  };
}

let page: Page;
const name = `Kelewele ${Date.now().toString(36)}`;

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'gmanager')",
  );
  page = await browser.newPage();
  await signInStaff(page, "admin", "gmanager", "/products?show=kitchen");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  // Verification returns to the page asked for at sign-in.
  await expect(page).toHaveURL(`${origin("admin")}/products?show=kitchen`);
});

test.afterAll(async () => {
  await page.close();
});

test("the products table lists the Kitchen menu", async () => {
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
  const table = page.getByRole("table", { name: "Kitchen products" });
  await expect(table.getByRole("link", { name: "Jollof Rice", exact: true })).toBeVisible();
  await expect(table).not.toContainText("Evasda Tom Brown"); // a Store product
  // Retried: text typed before hydration does not reach the filter.
  await expect(async () => {
    // Cleared first: text typed before hydration stays in the field, and typing the
    // same text again would not reach the filter.
    const search = page.getByRole("searchbox", { name: "Search products" }).last();
    await search.fill("");
    await search.fill("goat");
    await expect(table.getByRole("row")).toHaveCount(3, { timeout: 1_000 }); // header + 2 goat dishes
  }).toPass();
});

test("Export gives only the picked products, with their division's price", async () => {
  await page.getByRole("searchbox", { name: "Search products" }).last().fill("");
  await expect(page.getByRole("button", { name: "Export as CSV" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Select Jollof Rice", exact: true }).check();
  const { name, lines } = await exported(page);
  expect(name).toMatch(/^products-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(lines[0]).toMatch(/^Name,Brand,Pack,Price,Barcode,SKU,Category,Tax,Description,Division,Status/);
  expect(lines.find((l) => l.startsWith("Jollof Rice,"))).toMatch(/,Kitchen,Active,/);
  expect(lines.slice(1).every((l) => l.startsWith("Jollof Rice,"))).toBe(true);
  await page.getByRole("button", { name: "Clear selection" }).click();
});

test("a new product with a photo is created and appears on the Kitchen menu", async ({ browser }) => {
  await page.goto(`${origin("admin")}/products?show=kitchen`);
  await page.getByRole("button", { name: "New product" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("textbox", { name: "Price" }).fill("6.50");
  await page.getByLabel("Category").selectOption({ label: "Sides" });
  await page.locator(`input[type=file][name=photo]`).setInputFiles(PICTURE);
  await page.getByRole("button", { name: "Create product" }).click();

  // A save returns to the table, which names what was created.
  await expect(page).toHaveURL(/\/products\?show=kitchen&created=[0-9a-f-]{36}$/);
  await expect(page.getByRole("status")).toHaveText(`“${name}” was created.`);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("$6.50");

  const menu = await browser.newPage();
  await menu.goto(`${origin("kitchen")}/#sides`);
  await expect(menu.getByRole("region", { name: "Dishes" })).toContainText(name);
  await expect(menu.getByRole("region", { name: "Dishes" })).toContainText("$6.50");
  await menu.close();
});

test("a replaced main photo comes off the product, and its file leaves the storage (ADR-148)", async () => {
  const photos = async (): Promise<string[]> =>
    (
      await sql(
        `select i.storage_path from public.product_images i join public.products p on p.id = i.product_id
         where p.name = $1`,
        [name],
      )
    ).rows.map((r) => r.storage_path);
  const [old] = await photos();
  await page.getByRole("link", { name, exact: true }).click();
  await page.locator("input[type=file][name=photo]").setInputFiles(PICTURE);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(`“${name}” was saved.`);
  const now = await photos();
  expect(now).toHaveLength(1);
  expect(now[0]).not.toBe(old);
  expect(await storedPictures([old!, now[0]!])).toEqual(now);
});

test("editing the price saves and shows in the table", async () => {
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("textbox", { name: "Price" }).fill("7.25");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/products\?show=kitchen&saved=[0-9a-f-]{36}$/);
  await expect(page.getByRole("status")).toHaveText(`“${name}” was saved.`);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("$7.25");
});

test("Pieces: a size says how many it holds, on the menu too (ADR-146)", async ({ browser }) => {
  await page.getByRole("link", { name, exact: true }).click();
  const pieces = page.getByRole("textbox", { name: "Pieces" });
  await expect(pieces).toHaveValue("");
  await pieces.fill("0");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Pieces is a whole number" }).first()).toBeVisible();
  await pieces.fill("6");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(`“${name}” was saved.`);

  const menu = await browser.newPage();
  await menu.goto(`${origin("kitchen")}/#sides`);
  const dish = menu.getByRole("region", { name: "Dishes" });
  await expect(dish).toContainText(name);
  await expect(dish).toContainText("6 pcs");
  await menu.close();
});

test("archiving moves it to the Archived tab", async () => {
  await page.goto(`${origin("admin")}/products?show=kitchen&q=${encodeURIComponent(name)}`);
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("table", { name: "Kitchen products" })).toHaveCount(0);
  await page.getByLabel("Status", { exact: true }).selectOption("archived");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("Archived");
});

test("Options & extras: a manager creates a group with extra prices, then archives it", async () => {
  const group = `Sauces ${Date.now().toString(36)}`;
  await page.goto(`${origin("admin")}/kitchen/options`);
  await expect(page.getByRole("heading", { level: 1, name: "Options & extras" })).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "New group" });
  // Retried: a click before hydration is lost.
  await expect(async () => {
    await page.getByRole("button", { name: "New group" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByPlaceholder("e.g. Extras").fill(group);
  await dialog.getByRole("radio", { name: "Several" }).check({ force: true });
  await dialog.getByLabel("Option name").nth(0).fill("Shito");
  await dialog.getByLabel("Option name").nth(1).fill("Green pepper");
  await dialog.getByLabel("Extra price for Shito").fill("1.50");
  await dialog.getByRole("button", { name: "Create group" }).click();
  const row = page.getByRole("row").filter({ hasText: group });
  await expect(row).toContainText("Shito +$1.50, Green pepper");
  await expect(row).toContainText("Up to 2");

  await row.getByRole("button", { name: `Actions for ${group}` }).click();
  await page.getByRole("menuitem", { name: /^Archive/ }).click();
  await page
    .getByRole("dialog", { name: `Archive ${group}?` })
    .getByRole("button", { name: "Archive" })
    .click();
  await expect(row).toHaveCount(0);
});

test("Categories: a manager creates one, moves it up, gives it a photo, and archives it", async ({ browser }) => {
  const category = `Small chops ${Date.now().toString(36)}`;
  await page.goto(`${origin("admin")}/kitchen/categories`);
  const dialog = page.getByRole("dialog", { name: "New category" });
  await expect(async () => {
    await page.getByRole("button", { name: "New category" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByPlaceholder("e.g. Small chops").fill(category);
  await dialog.getByRole("radio", { name: "croissant" }).check({ force: true });
  await dialog.getByRole("button", { name: "Create category" }).click();
  const rows = page.getByRole("table", { name: "Categories" }).getByRole("row");
  const row = rows.filter({ hasText: category });
  await expect(row).toBeVisible();
  // New categories go last; moving it up swaps it with the one above.
  await expect(rows.last()).toContainText(category);
  await row.getByRole("button", { name: `Move ${category} up` }).click();
  await expect(rows.nth(-2)).toContainText(category);

  // Its photo takes the icon's place, here and beside the dishes (ADR-154).
  await sql(
    `insert into public.category_assignments (offering_id, category_id)
     select o.id, c.id from public.categories c
     join public.division_offerings o on o.division_id = c.division_id
     join public.products p on p.id = o.product_id where p.name = 'Jollof Rice' and c.name = $1`,
    [category],
  );
  const edit = async (change: () => Promise<void>) => {
    await row.getByRole("button", { name: `Actions for ${category}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await change();
    await panel.getByRole("button", { name: /^Save/ }).click();
    await expect(panel).toBeHidden();
  };
  // A click outside closes the panel; with something typed, the first one says it is not saved.
  const panel = page.getByRole("dialog", { name: category });
  const outside = () => page.mouse.click(40, 600);
  await row.getByText(category).click();
  await expect(panel).toBeVisible();
  await outside();
  await expect(panel).toBeHidden();
  await row.getByText(category).click();
  await panel.getByPlaceholder("e.g. Small chops").fill("Something else");
  await outside();
  await expect(panel.getByRole("status")).toHaveText("Not saved. Click again to close.");
  await outside();
  await expect(panel).toBeHidden();
  await expect(row).toBeVisible();

  const menu = await browser.newPage();
  const entry = menu.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: category });
  try {
    await expect(row.locator("img")).toHaveCount(0);
    await edit(() => panel.getByLabel("Category photo").setInputFiles(PICTURE));
    await expect(row.locator("img")).toBeVisible();
    const { rows: stored } = await sql("select image_path from public.categories where name = $1", [category]);
    const picture: string = stored[0].image_path;
    expect(await storedPictures([picture])).toEqual([picture]);
    await menu.goto(origin("kitchen"));
    await expect(entry.locator("img")).toHaveAttribute("src", new RegExp(picture));

    await edit(() => panel.getByRole("button", { name: "Remove photo" }).click());
    await expect(row.locator("img")).toHaveCount(0);
    expect(await storedPictures([picture])).toEqual([]);
    await menu.reload();
    await expect(entry).toBeVisible();
    await expect(entry.locator("img")).toHaveCount(0);
  } finally {
    await menu.close();
    await sql(
      "delete from public.category_assignments where category_id in (select id from public.categories where name = $1)",
      [category],
    );
  }

  await row.getByRole("button", { name: `Actions for ${category}` }).click();
  await page.getByRole("menuitem", { name: /^Archive/ }).click();
  await page
    .getByRole("dialog", { name: `Archive ${category}?` })
    .getByRole("button", { name: "Archive" })
    .click();
  await expect(row).toHaveCount(0);
});

test("a group or category made by mistake is deleted; one in use says why not (ADR-129)", async () => {
  const stamp = Date.now().toString(36);
  const group = `Oops group ${stamp}`;
  await page.goto(`${origin("admin")}/kitchen/options`);
  const groupDialog = page.getByRole("dialog", { name: "New group" });
  await expect(async () => {
    await page.getByRole("button", { name: "New group" }).click();
    await expect(groupDialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await groupDialog.getByPlaceholder("e.g. Extras").fill(group);
  await groupDialog.getByLabel("Option name").nth(0).fill("Plain");
  await groupDialog.getByRole("button", { name: "Create group" }).click();
  const groupRow = page.getByRole("row").filter({ hasText: group });
  await groupRow.getByRole("button", { name: `Actions for ${group}` }).click();
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await page
    .getByRole("dialog", { name: `Delete ${group}?` })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: `${group} was deleted.` })).toBeVisible();
  await expect(groupRow).toHaveCount(0);
  expect((await sql("select count(*)::int as n from public.modifier_groups where name = $1", [group])).rows[0].n).toBe(
    0,
  );

  const category = `Oops ${stamp}`;
  await page.goto(`${origin("admin")}/kitchen/categories`);
  const dialog = page.getByRole("dialog", { name: "New category" });
  await expect(async () => {
    await page.getByRole("button", { name: "New category" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await dialog.getByPlaceholder("e.g. Small chops").fill(category);
  await dialog.getByRole("button", { name: "Create category" }).click();
  const rows = page.getByRole("table", { name: "Categories" }).getByRole("row");
  const row = rows.filter({ hasText: category });
  await row.getByRole("button", { name: `Actions for ${category}` }).click();
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await page
    .getByRole("dialog", { name: `Delete ${category}?` })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(row).toHaveCount(0);
  expect((await sql("select count(*)::int as n from public.categories where name = $1", [category])).rows[0].n).toBe(0);

  // A category with products stays, and the pop-up says to archive it instead.
  const used = rows.filter({ hasText: "Sides" }).first();
  await used.getByRole("button", { name: /^Actions for Sides/ }).click();
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await page
    .getByRole("dialog", { name: /^Delete Sides/ })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText(/archive it instead/)).toBeVisible();
  await expect(used).toBeVisible();
});

test("staff without catalogue rights cannot open the editor", async ({ browser }) => {
  const other = await browser.newPage();
  await signInStaff(other, "admin", "kstaff", "/products/new");
  await expect(other.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await other.close();
});
