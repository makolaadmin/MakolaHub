"use client";

import { useEffect, useState } from "react";

/** As long as --motion-close in tokens/base.css, and a moment more. */
const CLOSE_MS = 200;

/** As long as --motion-fold, and a moment more. */
const FOLD_MS = 380;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Keeps what closes on the page while it fades (UI_UX §2.8). Render it while `shown`, and
 * spread `leaving` on it: it is then out of reach for the pointer, the keyboard and screen
 * readers, and its stylesheet fades `[data-leaving]`.
 */
export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), still() ? 0 : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);
  return {
    shown: open || mounted,
    leaving: !open && mounted ? ({ "data-leaving": "", "aria-hidden": true, inert: true } as const) : null,
  };
}

/** The same for something that says a value: what it said last stays readable while it fades. */
export function useKept<T extends string | number | object>(value: T | null) {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return { ...usePresence(value !== null), value: value ?? last };
}

interface Row<T> {
  readonly key: string;
  readonly item: T;
  readonly gone: boolean;
}

/** The new list, with the rows that left it still in their old places. */
function withLeaving<T>(rows: readonly Row<T>[], items: readonly T[], keyOf: (item: T) => string): Row<T>[] {
  const next: Row<T>[] = items.map((item) => ({ key: keyOf(item), item, gone: false }));
  rows.forEach((row, i) => {
    if (next.some((n) => n.key === row.key)) return;
    const before = i > 0 ? next.findIndex((n) => n.key === rows[i - 1]?.key) : -1;
    next.splice(before + 1, 0, { ...row, gone: true });
  });
  return next;
}

/**
 * A list whose rows fold away when they are taken out (UI_UX §2.8). Put each row in
 * `<Reveal open={!gone}>`. `items` must be the same array until the list changes.
 */
export function useExiting<T>(items: readonly T[], keyOf: (item: T) => string): readonly Row<T>[] {
  const [rows, setRows] = useState(() => withLeaving([], items, keyOf));
  const [seen, setSeen] = useState(items);
  if (seen !== items) {
    setSeen(items);
    setRows(withLeaving(rows, items, keyOf));
  }
  useEffect(() => {
    if (!rows.some((row) => row.gone)) return;
    const timer = window.setTimeout(() => setRows((all) => all.filter((row) => !row.gone)), still() ? 0 : FOLD_MS);
    return () => window.clearTimeout(timer);
  }, [rows]);
  return rows;
}
