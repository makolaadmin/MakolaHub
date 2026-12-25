import type { FocusEvent } from "react";

/**
 * For a side list that holds its place while the footer slides over it (UI_UX §5.7): when the
 * keyboard reaches something the footer covers, the page goes back up until it shows.
 */
export function keepInSight(event: FocusEvent<HTMLElement>) {
  const target = event.target;
  const main = target.closest("main");
  if (!main) return;
  // After the browser's own scroll to what has the focus.
  requestAnimationFrame(() => {
    const covered = target.getBoundingClientRect().bottom + 12 - main.getBoundingClientRect().bottom;
    if (covered > 0) window.scrollBy({ top: -covered, behavior: "instant" });
  });
}
