"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Starts reading a row's panel before it opens: when the pointer rests on the row (80ms),
 * presses it, or its button is focused. The panel then asks `load(id)` and usually gets an
 * answer already on its way. A failed read (rejected, or refused by `kept`) is forgotten, so
 * opening again asks afresh; everything is forgotten when `fresh` changes (the list was read again).
 */
export function usePreload<T>(read: (id: string) => Promise<T>, kept: (value: T) => boolean, fresh: unknown) {
  const reads = useRef(new Map<string, Promise<T>>());
  const resting = useRef<number | undefined>(undefined);

  useEffect(() => {
    reads.current.clear();
  }, [fresh]);
  useEffect(() => () => window.clearTimeout(resting.current), []);

  const load = useCallback(
    (id: string) => {
      let found = reads.current.get(id);
      if (!found) {
        const started = read(id);
        found = started;
        reads.current.set(id, started);
        const forget = () => {
          if (reads.current.get(id) === started) reads.current.delete(id);
        };
        started.then((value) => (kept(value) ? undefined : forget()), forget);
      }
      return found;
    },
    [read, kept],
  );

  /** For the row: rest, press and leave. */
  const row = (id: string) => ({
    onPointerEnter: () => {
      window.clearTimeout(resting.current);
      resting.current = window.setTimeout(() => void load(id), 80);
    },
    onPointerLeave: () => window.clearTimeout(resting.current),
    onPointerDown: () => void load(id),
  });

  /** For the row's button: focus. */
  const focus = (id: string) => ({ onFocus: () => void load(id) });

  return { load, row, focus };
}
