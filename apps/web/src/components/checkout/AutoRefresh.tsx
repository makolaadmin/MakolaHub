"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Refetches the order page while it is still in progress (FR-C-32): every
 * `seconds` while the tab is visible, and at once when it becomes visible again.
 */
export function AutoRefresh({ active, seconds }: { active: boolean; seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, seconds, router]);
  return null;
}
