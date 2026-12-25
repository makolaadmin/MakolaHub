"use client";

import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useOptimistic, useRef } from "react";
import { ChevronDown } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import styles from "./admin.module.css";

/**
 * All, Kitchen or Store, on a page that lists both (ADR-093): a dropdown like the filters
 * beside it, not a switch (owner, 2026-12-23). Nothing for staff who see one division.
 */
export function DivisionFilter({
  divisions,
  all,
  value,
  onChange,
}: {
  divisions: readonly DivisionCode[];
  /** What both together are called: "All staff", "All orders". */
  all: string;
  value: Show;
  onChange: (value: Show) => void;
}) {
  // The choice shows at once, while the page it opens is still loading.
  const [shown, setShown] = useOptimistic(value);
  const choose = (next: Show) =>
    startTransition(() => {
      setShown(next);
      onChange(next);
    });
  // One picked while the page was still loading is kept until the address can be changed:
  // Next follows the address only once the whole page has started.
  const select = useRef<HTMLSelectElement>(null);
  const started = useRef(false);
  const early = useRef<Show | null>(null);
  useLayoutEffect(() => {
    early.current ??= (select.current?.value as Show | undefined) ?? null;
  }, []);
  const chooseEarly = useEffectEvent(() => {
    started.current = true;
    if (early.current && early.current !== value) choose(early.current);
  });
  useEffect(() => {
    const timer = setTimeout(() => chooseEarly(), 0);
    return () => clearTimeout(timer);
  }, []);
  if (divisions.length < 2) return null;
  return (
    <span className={`${styles.filterSelect} ${styles.divisionFilter}`} data-division-filter="">
      <select
        ref={select}
        value={shown}
        aria-label="Kitchen or Store"
        onChange={(event) => {
          const next = event.target.value as Show;
          if (started.current) choose(next);
          else early.current = next;
        }}
      >
        <option value="all">{all}</option>
        {divisions.map((d) => (
          <option key={d} value={d}>
            {DIVISION_WORDS[d].name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </span>
  );
}
