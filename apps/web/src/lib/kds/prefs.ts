import { useCallback, useSyncExternalStore } from "react";

/**
 * What one screen remembers about itself: its text size and whether "To make" is open.
 * Nothing about orders, and never a token. Works for the visit when storage is blocked.
 */

export const TEXT_SIZES = [0.85, 1, 1.15, 1.3, 1.5, 1.75] as const;

const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** A remembered value; the server's page and the first render use the fallback. */
export function useRemembered(key: string, fallback: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key) ?? fallback,
    () => fallback,
  );
  const save = useCallback(
    (next: string) => {
      memory.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Kept in memory for this visit.
      }
      for (const listener of listeners) listener();
    },
    [key],
  );
  return [value, save];
}

/** The text size one step up or down; stays put at either end. An unknown size counts as normal. */
export function stepSize(current: number, step: 1 | -1): number {
  const at = TEXT_SIZES.indexOf(current as (typeof TEXT_SIZES)[number]);
  const from = at < 0 ? 1 : at;
  return TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, from + step))]!;
}
