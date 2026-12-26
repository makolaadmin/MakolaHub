import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { resetThrottling, signInStaff, sql, totp } from "./auth-helpers";
import { origin } from "./env";

/**
 * Assets (ADR-108): the Kitchen manager (`kmanager`, two-step sign-in), made an admin for this
 * spec only and put back afterwards as admin-settings does, so the owner's own `admin` and
 * `gmanager` authenticators are never touched. It sets up a place and a supplier, adds a group
 * of four, moves one of them (it splits off with its own tag), adds a paper and a photo,
 * finds it by its label, exports the list, plans its service, logs a service and a repair,
 * corrects and takes back the repair, reads the Maintenance page, retires the rest and brings
 * it back. Kitchen staff see the asset without its costs and may move it, not change it or log
 * its service. Names carry the run, so runs never collide with each other or with pgTAP 48/49.
 */

test.describe.configure({ mode: "serial" });

const PHOTO = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../supabase/seed/images/product-images/products/00000000-0000-4000-8000-0000000b0004/00000000-0000-4000-8000-0000000a1004.webp",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const run = Date.now().toString(36);
const place = `Back store ${run}`;
const supplier = `Kitchen Fix ${run}`;
const name = `Test mixer ${run}`;
const serial = `SN-${run}`.toUpperCase();
const admin = (p: string) => `${origin("admin")}${p}`;

let page: Page;

/**
 * Setup lists 50 a page, by name. Places this spec made on earlier runs stay (assets used them),
 * so a new one can be on a later page: turn to the first page, then forward until it shows.
 */
async function turnTo(table: Locator, label: string): Promise<Locator> {
  const pages = page.getByRole("navigation", { name: "Pages" });
  const previous = pages.getByLabel("Previous page");
  const next = pages.getByLabel("Next page");
  const row = table.getByRole("button", { name: label, exact: true });
  while ((await previous.count()) && (await previous.getAttribute("aria-disabled")) !== "true") await previous.click();
  while (!(await row.count()) && (await next.count()) && (await next.getAttribute("aria-disabled")) !== "true") {
    await next.click();
  }
  await expect(row).toBeVisible();
  return row;
}
/** The number on the Places tab, which counts every page. */
async function placeCount(): Promise<number> {
  return Number((await page.getByRole("radio", { name: /^Places/ }).textContent())?.replace(/\D/g, ""));
}
let assetUrl = "";
/** The admin role kmanager holds while this spec runs. */
let adminRole = "";

test.beforeAll(async ({ browser }) => {
  await resetThrottling();
  const { rows } = await sql(
    `insert into public.staff_role_assignments (staff_member_id, role_id)
     select s.id, r.id from public.staff_members s, public.roles r
     where s.username = 'kmanager' and r.key = 'platform_admin' returning id`,
  );
  adminRole = rows[0].id;
  await sql(
    "delete from auth.mfa_factors where user_id = (select auth_user_id from public.staff_members where username = 'kmanager')",
  );
  page = await browser.newPage();
  await signInStaff(page, "admin", "kmanager", "/assets");
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const secret = (await page
    .locator("span", { hasText: /^[A-Z2-7]{16,}$/ })
    .first()
    .textContent())!.trim();
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).toHaveURL(admin("/assets"));
});

test.afterAll(async () => {
  if (adminRole) await sql("delete from public.staff_role_assignments where id = $1", [adminRole]);
  await page.close();
});

test("the register opens from the sidebar", async () => {
  await expect(page.getByRole("heading", { level: 1, name: "Assets" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Assets", exact: true }).first()).toHaveAttribute("href", "/assets");
  const overview = page.getByLabel("Overview");
  const show = page.getByRole("combobox", { name: "Show" });
  await expect(show).toHaveValue("all");
  // A card filters like the Show choice; a second click goes back to all.
  const repair = overview.getByRole("link", { name: /^In repair/ });
  await repair.click();
  await expect(page).toHaveURL(/show=repair/);
  await expect(repair).toHaveAttribute("aria-current", "true");
  await expect(show).toHaveValue("repair");
  await repair.click();
  await expect(page).not.toHaveURL(/show=/);
  await show.selectOption({ label: "Service due" });
  await expect(page).toHaveURL(/show=service/);
  await show.selectOption({ label: "All assets" });
  await expect(page).not.toHaveURL(/show=/);
});

test("a place and a supplier are added", async () => {
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await expect(page).toHaveURL(admin("/assets/setup"));
  await expect(page.getByRole("heading", { level: 1, name: "Setup" })).toBeVisible();
  await page.getByRole("button", { name: "New place" }).click();
  const panel = page.getByRole("dialog", { name: "New place" });
  await panel.getByLabel("Name").fill(place);
  const before = await placeCount();
  await panel.getByRole("button", { name: "Add place" }).click();
  await expect(page.getByRole("radio", { name: /^Places/ })).toContainText(String(before + 1));
  await turnTo(page.getByRole("table", { name: "Places" }), place);

  // Suppliers are the whole business's, under Inventory (ADR-110).
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Suppliers", exact: true }).click();
  await expect(page).toHaveURL(admin("/suppliers"));
  await page.getByRole("button", { name: "New supplier" }).click();
  const supplierPanel = page.getByRole("dialog", { name: "New supplier" });
  await supplierPanel.getByLabel("Name").fill(supplier);
  await supplierPanel.getByLabel("Email").fill("not an email");
  await supplierPanel.getByRole("button", { name: "Add supplier" }).click();
  await expect(supplierPanel.getByText("This is not an email address")).toBeVisible();
  await supplierPanel.getByLabel("Email").fill("fix@example.test");
  await supplierPanel.getByRole("button", { name: "Add supplier" }).click();
  await expect(page.getByRole("table", { name: "Suppliers" })).toContainText(supplier);
});

test("a group of four is added", async () => {
  await page.goto(admin("/assets/new"));
  await expect(page.getByRole("heading", { level: 1, name: "New asset" })).toBeVisible();
  await page.getByRole("button", { name: "Add asset" }).click();
  await expect(page.getByText("Give the asset a name")).toBeVisible();

  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("combobox", { name: "Category" }).selectOption({ label: "Kitchen equipment" });
  await page.getByRole("textbox", { name: "Quantity" }).fill("4");
  await page.getByRole("textbox", { name: "Make" }).fill("Hobart");
  await page.getByRole("textbox", { name: "Serial number" }).fill(serial);
  await page.getByRole("combobox", { name: "Supplier" }).selectOption({ label: supplier });
  await page.getByRole("textbox", { name: "Price each" }).fill("250");
  await page.getByRole("combobox", { name: "Place" }).selectOption({ label: place });
  await page.getByRole("button", { name: "Add asset" }).click();

  await expect(page).toHaveURL(/\/assets\/[0-9a-f-]{36}$/);
  assetUrl = page.url();
  await expect(page.getByText(/added as A-\d{4,}/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(page.getByText("4 pieces")).toBeVisible();
  await expect(page.getByRole("region", { name: "Value" })).toContainText("$1,000.00");
  await expect(page.getByRole("region", { name: "History" })).toContainText(`Added (4)`);
});

test("moving one of the four splits it off with its own tag", async () => {
  await page.getByRole("button", { name: "Move", exact: true }).click();
  const panel = page.getByRole("dialog", { name: `Move ${name}` });
  await panel.getByLabel("How many (of 4)").fill("1");
  await expect(panel.getByText(/1 moves with a new tag/)).toBeVisible();
  await panel.getByLabel("Division").selectOption({ label: "Makola Kitchen" });
  await panel.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByText(new RegExp(`1 of ${name} moved as A-\\d{4,}`))).toBeVisible();
  await expect(page.getByText("3 pieces")).toBeVisible();
  const part = page.getByRole("region", { name: "Group" }).getByRole("link", { name: /A-\d{4,} ×1/ });
  await expect(part).toBeVisible();
  await expect(page.getByRole("region", { name: "History" })).toContainText("1 split off as");
});

test("a paper and a photo are added", async () => {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Add a paper" }).click();
  const panel = page.getByRole("dialog", { name: "Add a paper" });
  await panel.getByLabel("Kind").selectOption({ label: "Manual" });
  await panel
    .locator('input[type="file"]')
    .setInputFiles({ name: "mixer-manual.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(panel.getByLabel("Name")).toHaveValue("mixer-manual");
  await panel.getByRole("button", { name: "Add paper" }).click();
  const papers = page.getByRole("region", { name: "Papers" });
  await expect(papers.getByRole("link", { name: "mixer-manual" })).toHaveAttribute("href", /token=/);

  await page.locator('input[type="file"][aria-label="Photo"]').setInputFiles(PHOTO);
  await expect(page.getByText("Photo saved.")).toBeVisible();
  await expect(page.getByRole("img", { name })).toBeVisible();
});

test("a label typed or scanned opens its asset", async () => {
  const tag = (await page.locator("h1 span span").last().textContent())!.trim();
  await page.goto(admin("/assets"));
  const search = page.getByLabel("Search assets");
  await search.fill(serial.toLowerCase());
  await expect(page.getByRole("table", { name: "Assets" }).getByRole("row")).toHaveCount(2);
  await search.fill(`https://admin.example/A/${tag}`.toLowerCase());
  await search.press("Enter");
  await expect(page).toHaveURL(assetUrl);
});

test("the list exports as CSV", async () => {
  await page.goto(admin(`/assets?q=${encodeURIComponent(name)}`));
  await expect(page.getByRole("table", { name: "Assets" })).toContainText(name);
  await page.getByRole("checkbox", { name: "Select all shown" }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^assets-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = (await readFile((await file.path())!, "utf8"))
    .replace(/^\uFEFF/, "")
    .trim()
    .split("\r\n");
  expect(lines[0]).toMatch(/^Tag,Name,Quantity,Category,Place/);
  expect(lines[0]).toContain("Estimated value");
  expect(lines.filter((l) => l.includes(name))).toHaveLength(2);
});

test("a service plan is added, and a service logged under it moves it", async () => {
  await page.goto(assetUrl);
  const service = page.getByRole("region", { name: "Service" });
  await service.getByRole("button", { name: "Add plan" }).click();
  const plan = page.getByRole("dialog", { name: "New plan" });
  await plan.getByRole("button", { name: "Add plan" }).click();
  await expect(plan.getByText("Give it a name")).toBeVisible();
  await plan.getByLabel("Name").fill("Descale");
  await plan.getByLabel("Usually done by").selectOption({ label: supplier });
  await plan.getByRole("button", { name: "Add plan" }).click();
  await expect(page.getByText(/Descale planned, first due/)).toBeVisible();
  const plans = service.getByRole("list", { name: "Service plans" });
  await expect(plans).toContainText("Every 3 months");
  await expect(plans).toContainText(supplier);

  await plans.getByRole("button", { name: "Log Descale" }).click();
  const log = page.getByRole("dialog", { name: "Log work" });
  await expect(log.getByLabel("Plan")).toHaveValue(/[0-9a-f-]{36}/);
  await expect(log.getByLabel("Done by")).toHaveValue(/[0-9a-f-]{36}/);
  await expect(log.getByText(/Next due/)).toBeVisible();
  await log.getByLabel("Work").fill("Descaled the bowl");
  await log.getByLabel("Cost").fill("45");
  await log.getByRole("button", { name: "Log service" }).click();
  await expect(page.getByText(/Service logged; Descale is next due \w{3} \d{1,2}, \d{4}\./)).toBeVisible();
  const records = service.getByRole("list", { name: "Repairs and services" });
  await expect(records).toContainText("Descaled the bowl");
  await expect(records).toContainText("$45.00");
});

test("a repair is logged, corrected and taken back", async () => {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Log work" }).click();
  const log = page.getByRole("dialog", { name: "Log work" });
  await log.getByLabel("Work").fill("Belt slipped");
  await log.getByLabel("Done by").selectOption({ label: "Someone else…" });
  await log.getByLabel("Name").fill("Kofi");
  await log.getByRole("button", { name: "Log repair" }).click();
  await expect(page.getByText("Repair logged.")).toBeVisible();
  const records = page.getByRole("list", { name: "Repairs and services" });
  await expect(records).toContainText("Kofi");

  await records.getByRole("button", { name: /Actions for the repair on/ }).click();
  await page.getByRole("menuitem", { name: "Correct…" }).click();
  const correct = page.getByRole("dialog", { name: "Correct repair" });
  await expect(correct.getByLabel("Name")).toHaveValue("Kofi");
  await correct.getByLabel("Work").fill("Belt replaced");
  await correct.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Repair corrected.")).toBeVisible();
  await expect(records).toContainText("Belt replaced");
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("Work: Belt slipped → Belt replaced");

  await records.getByRole("button", { name: /Actions for the repair on/ }).click();
  await page.getByRole("menuitem", { name: "Take back…" }).click();
  const back = page.getByRole("dialog", { name: "Take back repair?" });
  await back.getByRole("button", { name: "Take back" }).click();
  await expect(back.getByText("Say why")).toBeVisible();
  await back.getByLabel("Reason").fill("Logged on the wrong mixer");
  await back.getByRole("button", { name: "Take back" }).click();
  await expect(page.getByText("Repair taken back.")).toBeVisible();
  await expect(records).not.toContainText("Belt replaced");
  await expect(history).toContainText("Taken back: Logged on the wrong mixer");
});

test("Maintenance lists the plans and the log, and logs from them", async () => {
  await page.goto(admin("/maintenance"));
  await expect(page.getByRole("heading", { level: 1, name: "Maintenance" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Maintenance", exact: true }).first()).toHaveAttribute(
    "href",
    "/maintenance",
  );

  const overview = page.getByLabel("Overview");
  await expect(overview.getByRole("link")).toHaveCount(4);
  await overview.getByRole("link", { name: /^Plans/ }).click();
  await expect(page).toHaveURL(/show=plans/);
  await page.getByLabel("Search maintenance").fill(name);
  await expect(page).toHaveURL(/[?&]q=/);
  const plans = page.getByRole("table", { name: "Service plans" });
  await expect(plans).toContainText("Descale");
  await expect(plans).toContainText("Every 3 months");
  await plans.getByRole("button", { name: `Log Descale on ${name}` }).click();
  const log = page.getByRole("dialog", { name: "Log work" });
  await log.getByLabel("Work").fill("Checked the seals");
  await log.getByRole("button", { name: "Log service" }).click();
  await expect(page.getByText(/Service logged; Descale is next due/)).toBeVisible();

  // Log work in the header: the asset is chosen in the same panel first, and Back chooses again.
  const start = page.getByRole("dialog", { name: "Log work" });
  await expect(start).toHaveCount(0);
  await page.getByRole("button", { name: "Log work" }).click();
  const found = start
    .getByRole("list", { name: "Assets" })
    .getByRole("button", { name: new RegExp(name) })
    .first();
  await start.getByLabel("Find the asset").fill(name);
  await found.click();
  await expect(start.getByLabel("Work")).toBeVisible();
  await start.getByRole("button", { name: "Back" }).click();
  await expect(start.getByLabel("Find the asset")).toBeVisible();
  await found.click();
  await start.getByLabel("Work").fill("Tightened the lid hinge");
  await start.getByLabel("Status after").selectOption("");
  await start.getByRole("button", { name: "Log repair" }).click();
  await expect(page.getByText("Repair logged.", { exact: true })).toBeVisible();
  await expect(start).toHaveCount(0);

  await page.getByRole("combobox", { name: "Show" }).selectOption({ label: "Work done" });
  await expect(page).toHaveURL(/show=log/);
  const done = page.getByRole("table", { name: "Repairs and services" });
  await expect(done).toContainText("Checked the seals");
  await expect(done).toContainText("Tightened the lid hinge");
  await expect(done).toContainText("Descaled the bowl");
  await expect(done.getByRole("row", { name: /Belt replaced/ })).toContainText("Taken back");
  await expect(page.getByText(/\$45\.00 in all/)).toBeVisible();
  await page.getByLabel("Kind").selectOption({ label: "Repairs" });
  await expect(page).toHaveURL(/kind=repair/);
  await expect(done).not.toContainText("Checked the seals");
});

test("Kitchen staff see it without costs and may move it, not change it", async ({ browser }) => {
  const staff = await browser.newPage();
  await signInStaff(staff, "admin", "kstaff", new URL(assetUrl).pathname);
  await expect(staff.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(staff.getByRole("region", { name: "Value" })).toHaveCount(0);
  await expect(staff.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(staff.getByRole("button", { name: "Move", exact: true })).toBeVisible();
  const service = staff.getByRole("region", { name: "Service" });
  await expect(service).toContainText("Descale");
  await expect(service).not.toContainText("$45.00");
  await expect(service.getByRole("button", { name: /Log/ })).toHaveCount(0);
  await staff.goto(`${new URL(assetUrl).origin}/assets/new`);
  await expect(staff.getByRole("heading", { name: "You do not have access to this workspace" })).toBeVisible();
  await staff.close();
});

test("the rest is retired and can come back", async () => {
  await page.goto(assetUrl);
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Retire…" }).click();
  const panel = page.getByRole("dialog", { name: `Retire ${name}` });
  await panel.getByRole("button", { name: "Retire" }).click();
  await expect(panel.getByText("Say what happened")).toBeVisible();
  await panel.getByLabel("What happened").selectOption({ label: "Scrapped" });
  await panel.getByLabel("Reason").fill("Gearbox gone");
  await panel.getByRole("button", { name: "Retire" }).click();
  await expect(page.getByText(`${name} retired.`)).toBeVisible();
  await expect(page.getByText(/^Scrapped on/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Move", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Bring back…" }).click();
  const back = page.getByRole("dialog", { name: `Bring back ${name}` });
  await back.getByLabel("Reason").fill("Fixed after all");
  await back.getByRole("button", { name: "Bring back" }).click();
  await expect(page.getByText(`${name} is back, in storage.`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Where it is" })).toContainText("In storage");
});

test("what was made by mistake is deleted; what was used says why not (ADR-129)", async () => {
  const oops = `Oops ${run}`;
  // A place and a category nothing ever used go for good.
  await page.goto(admin("/assets/setup"));
  await page.getByRole("button", { name: "New place" }).click();
  const newPlace = page.getByRole("dialog", { name: "New place" });
  await newPlace.getByLabel("Name").fill(oops);
  const before = await placeCount();
  await newPlace.getByRole("button", { name: "Add place" }).click();
  await expect(page.getByRole("radio", { name: /^Places/ })).toContainText(String(before + 1));
  const places = page.getByRole("table", { name: "Places" });
  await (await turnTo(places, oops)).click();
  const placePanel = page.getByRole("dialog", { name: oops });
  await placePanel.getByRole("button", { name: "Delete", exact: true }).click();
  await placePanel.getByRole("button", { name: "Delete place" }).click();
  await expect(page.getByText(`${oops} deleted.`)).toBeVisible();
  await expect(places).not.toContainText(oops);

  // The place the mixers live in stays, and says to switch it off instead.
  await (await turnTo(places, place)).click();
  const usedPlace = page.getByRole("dialog", { name: place });
  await usedPlace.getByRole("button", { name: "Delete", exact: true }).click();
  await usedPlace.getByRole("button", { name: "Delete place" }).click();
  await expect(usedPlace.getByText(/assets are or were kept here; switch it off instead/i)).toBeVisible();
  await usedPlace.getByRole("button", { name: "Back" }).click();
  await usedPlace.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("radio", { name: /^Categories/ }).check({ force: true });
  await page.getByRole("button", { name: "New category" }).click();
  const newCategory = page.getByRole("dialog", { name: "New category" });
  await newCategory.getByLabel("Name").fill(oops);
  await newCategory.getByRole("button", { name: "Add category" }).click();
  const categories = page.getByRole("table", { name: "Categories" });
  await categories.getByRole("button", { name: oops, exact: true }).click();
  const categoryPanel = page.getByRole("dialog", { name: oops });
  await categoryPanel.getByRole("button", { name: "Delete", exact: true }).click();
  await categoryPanel.getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByText(`${oops} deleted.`)).toBeVisible();
  await expect(categories).not.toContainText(oops);

  // An asset added by mistake, with a plan nothing was logged under.
  await page.goto(admin("/assets/new"));
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(oops);
  await page.getByRole("combobox", { name: "Category" }).selectOption({ label: "Kitchen equipment" });
  await page.getByRole("button", { name: "Add asset" }).click();
  await expect(page).toHaveURL(/\/assets\/[0-9a-f-]{36}$/);
  const service = page.getByRole("region", { name: "Service" });
  await service.getByRole("button", { name: "Add plan" }).click();
  const newPlan = page.getByRole("dialog", { name: "New plan" });
  await newPlan.getByLabel("Name").fill("Polish");
  await newPlan.getByRole("button", { name: "Add plan" }).click();
  await expect(page.getByText(/Polish planned, first due/)).toBeVisible();
  await service.getByRole("button", { name: "Polish", exact: true }).click();
  const planPanel = page.getByRole("dialog", { name: "Edit plan" });
  await planPanel.getByRole("button", { name: "Delete", exact: true }).click();
  await planPanel.getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByText("Polish deleted.")).toBeVisible();
  await expect(service.getByRole("list", { name: "Service plans" })).toHaveCount(0);

  await page.getByRole("button", { name: `More actions for ${oops}` }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page
    .getByRole("dialog", { name: `Delete ${oops}?` })
    .getByRole("button", { name: "Delete asset" })
    .click();
  await expect(page).toHaveURL(admin("/assets?deleted=1"));
  await expect(page.getByText("The asset was deleted.")).toBeVisible();
  expect((await sql("select count(*)::int as n from public.assets where name = $1", [oops])).rows[0].n).toBe(0);

  // The mixers have a history, so they stay.
  await page.goto(assetUrl);
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  const used = page.getByRole("dialog", { name: `Delete ${name}?` });
  await used.getByRole("button", { name: "Delete asset" }).click();
  await expect(used.getByText(/retire it instead/i)).toBeVisible();
  await used.getByRole("button", { name: "Cancel" }).click();
});
