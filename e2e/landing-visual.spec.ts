import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { FIXED_TIME, origin } from "./env";

/**
 * Landing page visual comparison (M1.6): at most 0.5% of pixels may differ per
 * screenshot, excluding the hero video frame.
 *
 * Baselines in e2e/reference were captured from the reference landing page by
 * running this spec with MAKOLA_VISUAL_TARGET set to where it was served and
 * --update-snapshots (e2e/README.md).
 *
 * Retired for this app by ADR-049: the landing page now uses the storefront
 * design and no longer reproduces the reference, so the spec runs only when
 * MAKOLA_VISUAL_TARGET points at the reference page itself. The baselines are
 * kept as the record of the reference; never regenerate them from this app.
 */
test.skip(!process.env.MAKOLA_VISUAL_TARGET, "ADR-049: runs only against the reference page (MAKOLA_VISUAL_TARGET)");
const target = process.env.MAKOLA_VISUAL_TARGET ?? `${origin(null)}/`;

const viewports = [
  { width: 1440, height: 900 },
  { width: 1000, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
] as const;

/**
 * The hero video frame is excluded by hiding the element during the capture
 * (a mask would also cover the pinned header drawn over it).
 */
const shot = { stylePath: path.join(path.dirname(fileURLToPath(import.meta.url)), "screenshot.css") };

/** Two animation frames, so the rAF-driven header has applied its state. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );

const scrollTo = async (page: Page, top: number) => {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
  await settle(page);
  await page.waitForTimeout(400); // the header's .3s transitions
};

/** Loads the page with every lazy image decoded and fonts ready. */
async function load(page: Page) {
  await page.clock.setFixedTime(FIXED_TIME);
  await page.goto(target, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(40);
  }
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? img.decode().catch(() => undefined)
          : new Promise((resolve) => img.addEventListener("load", resolve, { once: true })),
      ),
    ).then(() => undefined),
  );
  await scrollTo(page, 0);
}

for (const viewport of viewports) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport });

    test("page at rest", async ({ page }) => {
      await load(page);
      await expect(page).toHaveScreenshot(`landing-${viewport.width}-top.png`, { ...shot, fullPage: true });
    });

    test("header states while scrolling", async ({ page }) => {
      await load(page);
      // Condensed and pinned, nav still showing (UI_UX §2.3).
      await scrollTo(page, 150);
      await expect(page).toHaveScreenshot(`landing-${viewport.width}-condensed.png`, shot);
      // Scrolling down tucks the nav row away.
      await scrollTo(page, 1400);
      await expect(page).toHaveScreenshot(`landing-${viewport.width}-tucked.png`, shot);
      // Scrolling up brings it back.
      await scrollTo(page, 1200);
      await expect(page).toHaveScreenshot(`landing-${viewport.width}-returned.png`, shot);
    });
  });
}
