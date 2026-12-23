"use client";

import { useLayoutEffect } from "react";

/** How many open windows hold the page now (a confirmation can sit on a side panel). */
let holders = 0;

function hold(): void {
  holders += 1;
  if (holders > 1) return;
  const root = document.documentElement;
  // The scrollbar, or the room `scrollbar-gutter` keeps for it, goes; padding of the
  // same width takes its place, so the page behind does not shift sideways.
  const gap = Math.max(0, window.innerWidth - document.body.getBoundingClientRect().width);
  root.style.overflow = "hidden";
  root.style.scrollbarGutter = "auto";
  document.body.style.paddingRight = gap > 0 ? `${gap}px` : "";
  // For bars pinned to the window's edges, which the body's padding does not reach.
  root.style.setProperty("--ui-scroll-gap", `${gap}px`);
}

function release(): void {
  holders -= 1;
  if (holders > 0) return;
  const root = document.documentElement;
  root.style.overflow = "";
  root.style.scrollbarGutter = "";
  root.style.removeProperty("--ui-scroll-gap");
  document.body.style.paddingRight = "";
}

/**
 * Keeps the page still while a window is open over it (owner request, 2026-12-22;
 * UI_UX §7). The page stays where it was, and scrolls again when the last window
 * closes or leaves the page. Every modal window, panel and sheet uses this. `media`
 * is for one that covers the page only at some widths (a sheet or drawer on phones).
 */
export function useHoldPageScroll(active: boolean, media?: string): void {
  useLayoutEffect(() => {
    if (!active) return;
    const query = media ? window.matchMedia(media) : null;
    let holding = false;
    const follow = () => {
      const wanted = query?.matches ?? true;
      if (wanted === holding) return;
      holding = wanted;
      if (wanted) hold();
      else release();
    };
    follow();
    query?.addEventListener("change", follow);
    return () => {
      query?.removeEventListener("change", follow);
      if (holding) release();
    };
  }, [active, media]);
}
