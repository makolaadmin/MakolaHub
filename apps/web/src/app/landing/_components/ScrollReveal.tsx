"use client";

import { useEffect } from "react";
import styles from "../landing.module.css";

/**
 * Scroll reveal (UI_UX §2.8). Elements marked `data-reveal="up"` fade and rise
 * into place the first time they scroll into view; in a `data-reveal="stagger"`
 * container the children do so one after another. Content is visible without
 * JavaScript and under reduced motion: only this effect hides it, and anything
 * already on screen when it starts is shown at once, so nothing flashes.
 */
export function ScrollReveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      return;
    }
    const elements = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    const height = window.innerHeight;
    for (const el of elements) {
      const box = el.getBoundingClientRect();
      if (box.top < height && box.bottom > 0) el.setAttribute("data-shown", "");
    }
    const root = document.documentElement;
    root.classList.add(styles.revealReady!);

    const observer = new IntersectionObserver(
      (entries) => {
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          // Several arriving together (a fast scroll) follow one another.
          el.style.setProperty("--reveal-delay", `${Math.min(order, 4) * 90}ms`);
          order += 1;
          el.setAttribute("data-shown", "");
          observer.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 },
    );
    for (const el of elements) if (!el.hasAttribute("data-shown")) observer.observe(el);

    return () => {
      observer.disconnect();
      root.classList.remove(styles.revealReady!);
    };
  }, []);

  return null;
}
