"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./landing-editor.module.css";

/**
 * The widths the landing page is laid out for. Its styles follow the window, not this frame, so
 * the frame is as wide as the layout the window's size calls for, and is then drawn smaller.
 */
const layoutWidth = () => (window.innerWidth > 1000 ? 1280 : window.innerWidth > 560 ? 800 : 390);

/** The real page's parts, drawn small (ADR-149). For the eyes only: the list beside it does the same by keyboard. */
export function LandingPreview({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  // Written straight to the element: a panel moves to its first field as it opens, before React
  // would draw a second time, and must find everything in place.
  useLayoutEffect(() => {
    const el = frame.current;
    const inner = page.current;
    if (!el || !inner) return;
    const fit = () => {
      const width = layoutWidth();
      inner.style.width = `${width}px`;
      inner.style.setProperty("zoom", String(el.clientWidth / width));
      el.dataset.ready = "";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} className={styles.frame} aria-hidden="true">
      <div className="theme-brand">
        <div ref={page} className={`theme-storefront ${styles.scaled}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
