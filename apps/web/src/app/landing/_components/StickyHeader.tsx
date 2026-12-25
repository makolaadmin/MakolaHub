"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "../landing.module.css";

/**
 * Sticky header (UI_UX §2.3): stays in flow until the utility bar has scrolled
 * away, then pins; condenses after a further 48px; beyond 120px the nav row tucks
 * away on scroll down and returns on scroll up. Classes are toggled directly in a
 * requestAnimationFrame callback so scrolling never re-renders React. Its height goes
 * to the page as --header-edge on every frame it changes, so what sticks under it
 * (the Kitchen's categories, the Store's filters) moves with it, never after it.
 */
export function StickyHeader({ children }: { children: ReactNode }) {
  const slotRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slot = slotRef.current;
    const bar = barRef.current;
    if (!slot || !bar) return;
    const topline = slot.previousElementSibling as HTMLElement | null;
    let lastY = window.scrollY;
    let ticking = false;

    const onScroll = (force: boolean) => {
      const y = Math.max(window.scrollY, 0);
      const start = topline?.offsetHeight ?? 0;
      const dy = y - lastY;
      bar.classList.toggle(styles.isFixed!, y > start);
      bar.classList.toggle(styles.isCondensed!, y > start + 48);
      if (y <= start + 120) bar.classList.remove(styles.isTucked!);
      else if (dy > 6) bar.classList.add(styles.isTucked!);
      else if (dy < -6) bar.classList.remove(styles.isTucked!);
      if (force || Math.abs(dy) > 6) lastY = y;
      ticking = false;
    };

    // The room it takes in the page: its full height, read with its motion off (half-way
    // through a change it would be wrong) and put back as it was, so a phone's address bar
    // coming or going neither moves the page nor opens the header.
    const measure = () => {
      const wasFixed = bar.classList.contains(styles.isFixed!);
      const wasTucked = bar.classList.contains(styles.isTucked!);
      bar.classList.add(styles.isMeasured!);
      bar.classList.remove(styles.isFixed!, styles.isCondensed!, styles.isTucked!);
      slot.style.height = `${bar.offsetHeight}px`;
      bar.classList.toggle(styles.isTucked!, wasTucked);
      if (wasFixed) onScroll(true);
      void bar.offsetHeight;
      bar.classList.remove(styles.isMeasured!);
    };

    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => onScroll(false));
      }
    };

    // Runs after layout and before the frame is painted: both move in the same frame.
    const root = document.documentElement;
    const height = new ResizeObserver(() => root.style.setProperty("--header-edge", `${bar.offsetHeight}px`));
    height.observe(bar);

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("load", measure);
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) measure();
    });
    measure();
    onScroll(true);

    return () => {
      cancelled = true;
      height.disconnect();
      root.style.removeProperty("--header-edge");
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", measure);
      window.removeEventListener("load", measure);
    };
  }, []);

  return (
    <div className={styles.headerSlot} ref={slotRef}>
      <div className={styles.siteHeader} ref={barRef}>
        {children}
      </div>
    </div>
  );
}
