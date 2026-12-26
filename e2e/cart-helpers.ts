import { expect, type Locator, type Page } from "@playwright/test";

/** The one cart, in the marketplace's header on every customer site (ADR-105). */
export const cartButton = (page: Page) => page.getByRole("banner").getByTestId("cart-button");

/** The header says how many are in the cart. The answer comes from the server, which can be slow in development. */
export async function expectInCart(page: Page, count: number) {
  await expect(cartButton(page)).toHaveAccessibleName(new RegExp(`, ${count} ${count === 1 ? "item" : "items"}$`), {
    timeout: 15_000,
  });
}

/** The card hangs just under the header's cart, over it and inside the window, however far the page is scrolled. */
export async function expectUnderCart(page: Page, card: Locator) {
  await expect(async () => {
    const [cart, box] = [await cartButton(page).boundingBox(), await card.boundingBox()];
    const middle = cart!.x + 24;
    const gap = box!.y - (cart!.y + cart!.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(12);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x).toBeLessThan(middle);
    expect(box!.x + box!.width).toBeGreaterThan(middle);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }).toPass({ timeout: 5_000 });
}

/** The address in the header opens Google's map in a window over the same page (ADR-106). */
export async function expectMapWindow(page: Page) {
  // A stand-in for Google's map: the test must not depend on the network. The page's own rules still apply to it.
  await page.route("https://www.google.com/maps**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Map</p>" }),
  );
  const refused: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
  });
  await page
    .getByRole("banner")
    .getByRole("link", { name: /Bellfort/ })
    .click();
  const map = page.getByRole("dialog", { name: "9051 West Bellfort Ave" });
  await expect(map).toBeVisible();
  await expect(map.frameLocator("iframe").getByText("Map")).toBeVisible();
  expect(refused).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(map).toBeHidden();
}

/** Opens the cart and presses its Checkout. */
export async function checkoutFromCart(page: Page) {
  await cartButton(page).click();
  await page
    .getByRole("dialog", { name: "Your cart" })
    .getByRole("link", { name: /^Checkout \$/ })
    .click();
}

/**
 * The checkout form listens. The header's cart can be ready before it, and a form submitted before React takes it
 * over goes to the server as a plain page submit.
 */
export async function checkoutReady(page: Page) {
  await page.waitForFunction(() => {
    const form = document.querySelector("#checkout-form");
    return !!form && Object.keys(form).some((key) => key.startsWith("__reactProps"));
  });
}

/**
 * The list at the side stays 16px under the header on every painted frame, from the first
 * scroll to the page's end and back: at the header's shortest, its tallest and in between.
 * Where what it stands beside ends, it goes up with it, and the footer never covers it.
 */
export async function expectListFollows(page: Page, list: Locator) {
  // The header's script has started: it gives the page its height.
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--header-edge") !== "");
  const seen = await list.evaluate(async (list) => {
    const bar = document.querySelector<HTMLElement>("[class*=siteHeader]")!;
    const footer = document.querySelector<HTMLElement>("footer")!;
    const beside = list.parentElement!;
    const gaps: string[] = [];
    let pushed = false;
    const heights = new Set<number>();
    const read = (at: string) => {
      const edge = bar.getBoundingClientRect().bottom;
      const box = list.getBoundingClientRect();
      const gap = box.top - edge;
      const end = beside.getBoundingClientRect().bottom - parseFloat(getComputedStyle(beside).paddingBottom);
      const room = Math.min(16, end - box.height - edge);
      if (room < 15) pushed = true;
      heights.add(Math.round(edge));
      if (Math.abs(gap - room) > 1) gaps.push(`${at}: ${gap.toFixed(1)}px under a header of ${edge.toFixed(1)}px`);
      const over = box.bottom - footer.getBoundingClientRect().top;
      if (over > -16) gaps.push(`${at}: ${over.toFixed(1)}px into the footer`);
    };
    // Every frame in which the header changes, read just before it is painted (after the page's
    // own observer). A timer reads too late on a busy computer: part of the next frame.
    let y = 0;
    let frames = 0;
    const moving = new ResizeObserver(() => {
      if (y > 0) frames += 1;
      if (y > 0) read(`moving at ${y}`);
    });
    // From where the header is pinned: a jump there from the top shows it unpinned for one frame.
    window.scrollTo({ top: 130, behavior: "instant" });
    await new Promise((done) => setTimeout(done, 450));
    moving.observe(bar);
    for (y of [200, 320, 500, 700, document.documentElement.scrollHeight, 700, 500, 400, 300, 200]) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise((done) => setTimeout(done, 450));
      read(`at rest at ${y}`);
    }
    moving.disconnect();
    return { gaps, frames, pushed, heights: [...heights].sort((a, b) => a - b) };
  });
  expect(seen.gaps).toEqual([]);
  // The page's end was reached, where the list goes up with it.
  expect(seen.pushed).toBe(true);
  // The header really did shrink and come back, and was watched doing it.
  expect(seen.frames).toBeGreaterThan(10);
  expect(seen.heights.at(-1)! - seen.heights[0]!).toBeGreaterThan(50);
}
