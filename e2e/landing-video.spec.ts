import { expect, test } from "@playwright/test";
import { origin } from "./env";

/**
 * The hero video plays (FR-L-07, M1.6). Runs in every browser project named
 * video-*. Playwright's WebKit build is not Safari: Safari itself is checked by hand.
 */
test("hero video plays", async ({ page }) => {
  await page.goto(`${origin(null)}/`);
  const video = page.locator("video");
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.readyState >= 3 && v.currentTime > 0.2), {
      timeout: 15_000,
    })
    .toBe(true);
  const source = await video.evaluate((v: HTMLVideoElement) => v.currentSrc);
  test.info().annotations.push({ type: "source", description: source });
  expect(source).toMatch(/\/media\/landing\/hero-blurred-(720|1080)\.(webm|mp4)$/);
  // The look is baked into these files. A CSS filter on playing video is redone on
  // the GPU every frame and made scrolling stutter (UI_UX §2.6), so there must be none.
  await expect(video).toHaveCSS("filter", "none");
});
