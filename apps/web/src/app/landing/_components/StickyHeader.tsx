"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "../landing.module.css";

/**
 * Sticky header (UI_UX §2.3): stays in flow until the utility bar has scrolled
 * away, then pins; condenses after a further 48px; beyond 120px the nav row tucks
 * away on scroll down and returns on scroll up. Classes are toggled directly in a
 * requestAnimationFrame callback so scrolling never re-renders React.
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

    const measure = () => {
      const wasFixed = bar.classList.contains(styles.isFixed!);
      bar.classList.remove(styles.isFixed!, styles.isCondensed!, styles.isTucked!);
      slot.style.height = `${bar.offsetHeight}px`;
      if (wasFixed) onScroll(true);
    };

    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => onScroll(false));
      }
    };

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
