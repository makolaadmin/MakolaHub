"use client";

import { useEffect } from "react";

/**
 * Lets the browser's own select lists open like every other dropdown (UI_UX §2.8), where the
 * browser can style them (`appearance: base-select`). Phones, tablets and other browsers keep
 * their own list. A styled select is as wide as its chosen option, so its natural width, that of
 * its longest one, is measured first and held: nothing beside it moves when the choice changes.
 */
export function SmoothSelects() {
  useEffect(() => {
    if (!CSS.supports("appearance", "base-select")) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // The pointer or the focus arrives before the list can be opened.
    const ready = (event: Event) => {
      const select = event.target instanceof Element ? event.target.closest("select") : null;
      if (!select || select.multiple || select.size > 1 || "smooth" in select.dataset) return;
      const width = select.getBoundingClientRect().width;
      if (String(select.computedStyleMap().get("width")) === "auto") select.style.minWidth = `${Math.ceil(width)}px`;
      select.dataset.smooth = "";
    };
    // Escape closes the open list only, not the panel or the calendar the select is in.
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && event.target instanceof Element && event.target.closest("select:open"))
        event.stopPropagation();
    };
    document.addEventListener("pointerover", ready);
    document.addEventListener("focusin", ready);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerover", ready);
      document.removeEventListener("focusin", ready);
    };
  }, []);
  return null;
}
