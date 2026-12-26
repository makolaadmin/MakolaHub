import type { FocusEvent } from "react";

/** The header's second row, which comes back on the way up, and a little air. */
const ROOM = 76;

/**
 * For a side list that goes up with the page at its end (UI_UX §5.7): when the keyboard
 * reaches something the sticky header covers, the page goes back up until it shows.
 */
export function keepInSight(event: FocusEvent<HTMLElement>) {
  const target = event.target;
  // After the browser's own scroll to what has the focus.
  requestAnimationFrame(() => {
    const header = parseFloat(document.documentElement.style.getPropertyValue("--header-edge")) || 0;
    const { top } = target.getBoundingClientRect();
    if (top < header) window.scrollBy({ top: top - header - ROOM, behavior: "instant" });
  });
}
