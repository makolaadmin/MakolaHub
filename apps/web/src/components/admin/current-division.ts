"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { DIVISION_COOKIE, currentDivision, divisionOfPath } from "./admin-nav";

/**
 * The division the person was last in, shared by the whole Admin frame. The frame is
 * drawn once (ADR-071), so the cookie it read then goes stale as soon as they move to
 * the other division: this keeps the latest one, and the cookie for the next full load.
 */
let latest: DivisionCode | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function rememberDivision(code: DivisionCode) {
  document.cookie = `${DIVISION_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
  if (latest === code) return;
  latest = code;
  listeners.forEach((l) => l());
}

/** Keeps the division of the page shown, so the sidebar's links open the same one next time. */
export function useRememberDivision(divisions: readonly DivisionCode[]) {
  const here = divisionOfPath(usePathname());
  useEffect(() => {
    if (here && divisions.includes(here)) rememberDivision(here);
  }, [here, divisions]);
}

/**
 * The division last used, on every page: the one in the path, else the last one
 * used, else the cookie as the frame read it (`remembered`), else the first allowed.
 */
export function useCurrentDivision(divisions: readonly DivisionCode[], remembered: string | null): DivisionCode | null {
  const pathname = usePathname();
  const last = useSyncExternalStore(
    subscribe,
    () => latest,
    () => null,
  );
  return currentDivision(pathname, last ?? remembered, divisions);
}
