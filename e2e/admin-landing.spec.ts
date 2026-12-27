import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resetThrottling, sql } from "./auth-helpers";
import { origin } from "./env";
import { LARGE, PICTURE, storedPictures } from "./picture-helpers";
import { ensureSpecAdmin, signInSpecAdmin } from "./spec-admin";

/**
 * The landing page set in Admin (ADR-149): each change is made there and read on the site as a
 * visitor sees it. What was saved before the spec is put back at the end.
 */

test.describe.configure({ mode: "serial" });

const ADMIN = {
  username: "e2e-landing",
  authId: "00000000-0000-4000-8000-0000000dda05",
  staffId: "00000000-0000-4000-8000-0000000ddb05",
  displayName: "Landing Tester",
};

let page: Page;
let site: Page;
let before: { key: string; content: string; version: number; updated_by: string | null; updated_at: string }[] = [];

/** The uploaded pictures a part shows now. */
async function pictures(key: string): Promise<string[]> {
  const { rows } = await sql("select content::text from public.landing_sections where key = $1", [key]);
  return (rows[0]?.content as string | undefined)?.match(/landing\/[0-9a-f-]+\.webp/g) ?? [];
}

const part = (name: string) => page.getByRole("dialog", { name });
async function open(name: string) {
  // Retried: a click before hydration does nothing.
  await expect(async () => {
    if (!(await part(name).isVisible())) await page.getByRole("button", { name, exact: true }).click();
    await expect(part(name)).toBeVisible({ timeout: 1_000 });
  }).toPass();
  return part(name);
}
async function save(name: string) {
  await part(name).getByRole("button", { name: "Save" }).click();
  await expect(part(name)).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: `${name} saved.` })).toBeVisible();
}
async function violations(p: Page): Promise<string[]> {
  // A panel still fading in has paler colors than it will have.
  await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const { violations: found } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  await resetThrottling();
  await ensureSpecAdmin(ADMIN);
  before = (await sql("select key, content::text, version, updated_by, updated_at from public.landing_sections")).rows;
  await sql("delete from public.landing_sections");
  // Contexts of their own, which the accessibility check needs.
  page = await (await browser.newContext()).newPage();
  site = await (await browser.newContext()).newPage();
  await signInSpecAdmin(page, ADMIN, "/landing-page");
});

test.afterAll(async () => {
  await sql("delete from public.landing_sections");
  for (const row of before) {
    await sql(
      "insert into public.landing_sections (key, content, version, updated_by, updated_at) values ($1, $2, $3, $4, $5)",
      [row.key, row.content, row.version, row.updated_by, row.updated_at],
    );
  }
  await page?.close();
  await site?.close();
});

test("the words at the top, and what its buttons open", async () => {
  expect(await violations(page)).toEqual([]);
  const panel = await open("Top of the page");
  expect(await violations(page)).toEqual([]);

  // Nothing is saved while something is missing.
  await panel.getByLabel("Heading *").fill("");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("Enter the heading")).toBeVisible();

  await panel.getByLabel("Heading *").fill("Fresh from Accra,");
  await panel.getByLabel("Label").fill("");
  await panel.getByLabel("Words of button 1").fill("Shop snacks");
  await panel.getByLabel("What button 1 opens").selectOption("category:store/snacks");
  await panel.getByLabel("Words of button 2").fill("Our story");
  await panel.getByLabel("What button 2 opens").selectOption("https://");
  await panel.getByLabel("Web address of button 2").fill("http://example.com/story");
  await save("Top of the page");

  await site.goto(`${origin(null)}/`);
  const top = site.locator("section", { has: site.locator("h1") });
  await expect(site.locator("h1")).toHaveText("Fresh from Accra, right here in Houston.");
  await expect(top).not.toContainText("Your neighborhood African market");
  await expect(top.getByRole("link", { name: "Shop snacks" })).toHaveAttribute(
    "href",
    `${origin("store")}/category/snacks`,
  );
  // Always a secure address, whatever was pasted.
  await expect(top.getByRole("link", { name: "Our story" })).toHaveAttribute("href", "https://example.com/story");
});

test("photos in place of the video, one after another, and back", async () => {
  test.setTimeout(60_000);
  let panel = await open("Top of the page");
  await panel.getByRole("radio", { name: "Photos" }).click();
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByRole("alert").filter({ hasText: "Add a photo" })).toBeVisible();
  await panel.getByLabel("Add photos").setInputFiles(PICTURE);
  // One photo has nothing to change to.
  await expect(panel.getByRole("radiogroup", { name: "Transition" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText(/needs to be at least 1000px wide/)).toBeVisible();
  await panel.getByLabel("Replace photo 1").setInputFiles(LARGE);
  await panel.getByLabel("Add photos").setInputFiles([LARGE, LARGE]);
  await panel.getByRole("button", { name: "Remove photo 3" }).click();
  await panel.getByRole("radio", { name: "Slide" }).click();
  await panel.getByRole("radio", { name: "4", exact: true }).click();
  await save("Top of the page");
  const top = await pictures("hero");
  expect(top).toHaveLength(2);

  await site.goto(`${origin(null)}/`);
  await expect(site.locator("video, [data-hero-poster]")).toHaveCount(0);
  const hero = site.locator("section", { has: site.locator("h1") });
  const shown = hero.locator("[data-slide='now'] img");
  await expect(shown).toHaveAttribute("src", new RegExp(top[0]!));
  await expect(hero.locator("[data-transition='slide']")).toBeVisible();
  expect(await violations(site)).toEqual([]);
  // It moves by itself; a visitor can go to a photo, and stop it there.
  await expect(shown).toHaveAttribute("src", new RegExp(top[1]!));
  await hero.getByRole("button", { name: "Pause the photos" }).click();
  await hero.getByRole("button", { name: "Photo 1 of 2" }).click();
  await site.waitForTimeout(5_000);
  await expect(shown).toHaveAttribute("src", new RegExp(top[0]!));

  // Back to the video: the photos stay for another day, until they are removed.
  panel = await open("Top of the page");
  await panel.getByRole("radio", { name: "Video" }).click();
  await save("Top of the page");
  await site.reload();
  await expect(site.locator("video")).toHaveCount(1);
  expect(await storedPictures(top)).toHaveLength(2);
  panel = await open("Top of the page");
  await panel.getByRole("radio", { name: "Photos" }).click();
  await panel.getByRole("button", { name: "Remove photo 2" }).click();
  await panel.getByRole("button", { name: "Remove photo 1" }).click();
  await panel.getByRole("radio", { name: "Video" }).click();
  await save("Top of the page");
  await expect.poll(() => storedPictures(top)).toEqual([]);
});

test("the banner's photo and points", async () => {
  let panel = await open("Banner");
  await panel.getByLabel("Replace photo 1").setInputFiles(PICTURE);
  await panel.getByLabel("Points").fill("Goat soup\n\nServes 10\n");
  await save("Banner");
  const [path] = await pictures("banner");
  expect(await storedPictures([path!])).toEqual([path]);
  await site.goto(`${origin(null)}/`);
  const banner = site.locator("#market");
  await expect(banner.getByRole("listitem")).toHaveText(["Goat soup", "Serves 10"]);
  await expect(banner.getByRole("button")).toHaveCount(0);
  const shown = banner.getByRole("img");
  await expect(shown).toHaveAttribute("src", new RegExp(path!));
  await shown.scrollIntoViewIfNeeded();
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(300);

  // The photo it replaces leaves the storage (ADR-148).
  panel = await open("Banner");
  await panel.getByLabel("Replace photo 1").setInputFiles(PICTURE);
  await save("Banner");
  await expect.poll(() => storedPictures([path!])).toEqual([]);
});

test("the categories: another one, its own photo, the order", async () => {
  const panel = await open("Categories");
  await panel.getByRole("button", { name: "Move Drinks up" }).click();
  await panel.getByRole("button", { name: "Remove Sides", exact: true }).click();
  await panel.getByRole("button", { name: "Add a category" }).click();
  // One category once.
  await panel.getByRole("combobox", { name: "Category 6" }).selectOption("store/drinks");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("This category is already in the list")).toBeVisible();
  await panel.getByRole("combobox", { name: "Category 6" }).selectOption("kitchen/goat-meat");
  await panel.getByLabel("Change the photo of Goat Meat").setInputFiles(PICTURE);
  await panel.getByRole("checkbox", { name: "Zoom in on Goat Meat" }).check();
  await save("Categories");

  await site.goto(`${origin(null)}/`);
  const tiles = site.locator("#categories a[data-division]");
  await expect(tiles).toHaveText(["Drinks", "Snacks", "Fried Rice", "Waakye", "Soups", "Goat Meat"]);
  await expect(tiles.last()).toHaveAttribute("href", `${origin("kitchen")}/#goat-meat`);
  await expect(tiles.last().locator("[data-crop='close'] img")).toHaveAttribute(
    "src",
    new RegExp((await pictures("categories"))[0]!),
  );
});

test("a part switched off leaves the page, its links and Browse", async () => {
  await page.getByRole("switch", { name: "Show Favorites" }).click();
  await expect(page.getByRole("switch", { name: "Show Favorites" })).toBeEnabled();
  await page.getByRole("button", { name: "Move Banner up" }).click();
  await expect(page.getByRole("button", { name: "Move Banner down" })).toBeEnabled();
  await expect(async () => {
    const { rows } = await sql("select content from public.landing_sections where key = 'layout'");
    expect(rows[0].content).toEqual({ off: ["favorites"], order: ["categories", "banner", "favorites"] });
  }).toPass();

  await site.goto(`${origin(null)}/`);
  await expect(site.locator("#market")).toBeVisible();
  await expect(site.locator("#products")).toHaveCount(0);
  const nav = site.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveText(["Restaurant", "Groceries", "Visit us"]);
  expect(await site.locator("a[href='#products']").count()).toBe(0);
  // The same header on the other sites.
  await site.goto(`${origin("store")}/`);
  await expect(nav.getByRole("link")).toHaveText(["Restaurant", "Groceries", "Visit us"]);
});

test("the header, the footer and the search result, on every site", async () => {
  let panel = await open("Header");
  await panel.getByLabel("Under the name").fill("Taste of home");
  await save("Header");
  panel = await open("Footer");
  await panel.getByLabel("Last words").fill("Akwaaba!");
  await panel.getByRole("button", { name: "Remove Shop", exact: true }).click();
  await save("Footer");
  panel = await open("Search engines");
  await panel.getByLabel("Title *").fill("Makola of Houston");
  await save("Search engines");

  await site.goto(`${origin(null)}/`);
  await expect(site).toHaveTitle("Makola of Houston");
  await site.goto(`${origin("kitchen")}/`);
  await expect(site.getByRole("banner")).toContainText("Taste of home");
  const footer = site.getByRole("contentinfo");
  await expect(footer).toContainText("Akwaaba!");
  await expect(footer.getByRole("link", { name: "Shop", exact: true })).toHaveCount(0);
  await expect(footer.getByRole("link", { name: "Store hours & location" })).toHaveAttribute(
    "href",
    `${origin(null)}/#visit`,
  );
});

test("a part someone else changed meanwhile is not written over", async () => {
  const panel = await open("Header");
  await sql("update public.landing_sections set version = version + 1 where key = 'header'");
  await panel.getByLabel("Under the name").fill("Too late");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("Someone else changed this part. Reload the page and try again.")).toBeVisible();
  await panel.getByRole("button", { name: "Cancel" }).click();
});

test("photos taken off leave the storage", async () => {
  const mine = [...(await pictures("categories")), ...(await pictures("banner"))];
  expect(mine).toHaveLength(2);
  await page.reload();
  const panel = await open("Categories");
  await panel.getByRole("button", { name: "Remove the photo of Goat Meat" }).click();
  await save("Categories");
  await (await open("Banner")).getByRole("button", { name: "Use the original" }).click();
  await save("Banner");
  await expect.poll(() => storedPictures(mine)).toEqual([]);
});
