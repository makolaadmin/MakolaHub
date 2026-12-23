import { expect, test, type Page } from "@playwright/test";
import { origin } from "./env";

/** /faq, /terms and /privacy: one section at a time, no page scrolling (UI_UX §2.10). */

const url = (path: string) => `${origin(null)}${path}`;
const forward = (page: Page) => page.getByRole("button", { name: /^(Next|Back to the start)/ });
const heading = (page: Page) => page.getByRole("heading", { level: 2 });

for (const [name, width, height] of [
  ["desktop", 1440, 900],
  ["small laptop", 1366, 640],
  ["phone", 390, 664],
  ["small phone", 360, 560],
] as const) {
  test(`${name}: every section fits the window with the footer in view`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of ["/faq", "/terms", "/privacy"]) {
      await page.goto(url(path));
      const footer = page.getByRole("contentinfo");
      await expect(footer.getByRole("link", { name: "Terms of service" })).toBeInViewport({ ratio: 1 });
      // The text is cut into pages once the scripts are in.
      await expect(page.locator("[role=group]")).toHaveAttribute("data-ready", "");
      // To the end and back to the start, one page at a time.
      for (let turns = 0; turns < 120; turns++) {
        const state = await page.evaluate(() => {
          const root = document.documentElement;
          const text = document.querySelector("[role=group]")!;
          const last = [...text.querySelectorAll("p, li")].at(-1)!.getBoundingClientRect();
          return {
            page: root.scrollHeight - root.clientHeight,
            sideways: root.scrollWidth - root.clientWidth,
            text: text.scrollHeight - text.clientHeight,
            endShown: last.right <= text.getBoundingClientRect().right + 2,
          };
        });
        const label = await forward(page).innerText();
        expect(state, `${path} ${await heading(page).innerText()}`).toMatchObject({ page: 0, sideways: 0, text: 0 });
        // The button offers the next section only once the end of this one is on screen.
        if (label !== "Next page") expect(state.endShown, `${path} ${await heading(page).innerText()}`).toBe(true);
        const before = `${await heading(page).innerText()} ${await page.getByText(/^Page \d+ of \d+$/).allInnerTexts()}`;
        await forward(page).click();
        if (label === "Back to the start") break;
        await expect
          .poll(
            async () =>
              `${await heading(page).innerText()} ${await page.getByText(/^Page \d+ of \d+$/).allInnerTexts()}`,
          )
          .not.toBe(before);
      }
      await expect(page.getByRole("button", { name: "Previous section" })).toBeDisabled();
    }
  });
}

test("a new section starts on its first page at once, so a quick second press skips nothing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url("/privacy"));
  await expect(
    page
      .getByText(/^Page 1 of \d+$/)
      .or(forward(page))
      .first(),
  ).toBeVisible();
  // Read straight after each press, before the browser sends its scroll event.
  const opened = await page.evaluate(async () => {
    const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const next = () =>
      [...document.querySelectorAll("button")].find((b) => /^(Next|Back to the start)/.test(b.innerText))!;
    const title = () => document.querySelector("h2")!.innerText;
    const seen: { title: string; count: string }[] = [];
    for (let i = 0; i < 120 && next().innerText !== "Back to the start"; i++) {
      const before = title();
      next().click();
      await Promise.resolve();
      const count = document.body.innerText.match(/Page \d+ of \d+/)?.[0] ?? "";
      if (title() !== before) seen.push({ title: title(), count });
      await frames();
    }
    return seen;
  });
  expect(opened.filter((s) => s.count).length).toBeGreaterThan(1);
  for (const { title, count } of opened) expect(count, title).toMatch(/^(Page 1 of \d+)?$/);
});

test("a section has its own address, and Back leaves the page", async ({ page }) => {
  await page.goto(url("/"));
  await page.goto(url("/terms#payment-and-refunds"));
  await expect(heading(page)).toHaveText("Payment and refunds");
  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Ordering and pickup", exact: true })
    .click();
  await expect(heading(page)).toHaveText("Ordering and pickup");
  await expect(page).toHaveURL(url("/terms#ordering-and-pickup"));
  await page.goBack();
  await expect(page).toHaveURL(url("/"));
});

test("a heading inside a section has an address too, and opens on its page", async ({ page }) => {
  await page.goto(url("/terms#allergens"));
  await expect(heading(page)).toHaveText("Ordering and pickup");
  await expect(page.getByRole("heading", { level: 3, name: "Allergens" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveCount(4);
});

test("search narrows the sections, opens the first match and marks it", async ({ page }) => {
  await page.goto(url("/terms"));
  const search = page.getByRole("searchbox", { name: "Search the terms" });
  await expect(async () => {
    await search.fill("");
    await search.fill("refund");
    await expect(page.getByText(/^Found in \d+ sections$/)).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(page.locator("mark").first()).toBeInViewport();
  await search.fill("zzzz");
  await expect(page.getByText("Nothing found. Try another word.")).toBeVisible();
});

test("the wheel and the arrow keys turn the pages", async ({ page }) => {
  await page.goto(url("/privacy#what-we-collect"));
  await expect(page.getByText(/^Page 1 of/)).toBeVisible();
  await page.getByRole("group", { name: "What we collect" }).press("ArrowRight");
  await expect(page.getByText(/^Page 2 of/)).toBeVisible();
  await page.getByRole("group", { name: "What we collect" }).hover();
  await page.mouse.wheel(0, -120);
  await expect(page.getByText(/^Page 1 of/)).toBeVisible();
});

test("FAQ: linked from the landing footer, one answer open at a time", async ({ page }) => {
  await page.goto(url("/"));
  await page.getByRole("contentinfo").getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(url("/faq"));
  const first = page.getByRole("button", { name: "How do I order online?" });
  const second = page.getByRole("button", { name: "Can I choose a pickup time?" });
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(async () => {
    // Retried: a click made before the page has hydrated does nothing.
    if ((await second.getAttribute("aria-expanded")) === "false") await second.click();
    await expect(second).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
  }).toPass();
  await expect(first).toHaveAttribute("aria-expanded", "false");
});

test("on a phone the sections open over the text and close on a choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(url("/faq"));
  const sections = page.getByRole("button", { name: /^Sections/ });
  await expect(async () => {
    if ((await sections.getAttribute("aria-expanded")) === "false") await sections.click();
    await expect(sections).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
  }).toPass();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Account and rewards" }).click();
  await expect(heading(page)).toHaveText("Account and rewards");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
  await expect(sections).toBeFocused();
});
