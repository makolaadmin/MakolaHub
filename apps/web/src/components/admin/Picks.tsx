"use client";

import { useState, type ReactNode } from "react";
import { ExportButton } from "./ExportButton";
import styles from "./admin.module.css";

const NONE: ReadonlySet<string> = new Set();

/**
 * The rows ticked in a list, to export them (owner request, 2026-12-26). Ticks stay while the
 * pages turn and start again when `filters`, what the list was narrowed by, changes. `listed` is
 * every row the filters show, for a list the browser holds: a ticked row that leaves it no
 * longer counts.
 */
export function usePicks(filters: string, onPage: readonly string[], listed?: readonly string[]) {
  const [at, setAt] = useState({ filters, ids: NONE });
  if (at.filters !== filters) setAt({ filters, ids: NONE });
  const held = at.filters === filters ? at.ids : NONE;
  const ids = listed ? new Set(listed.filter((id) => held.has(id))) : held;
  const set = (next: Iterable<string>) => setAt({ filters, ids: new Set(next) });
  const all = onPage.length > 0 && onPage.every((id) => ids.has(id));
  return {
    ids,
    all,
    toggle: (id: string) => set(ids.has(id) ? [...ids].filter((x) => x !== id) : [...ids, id]),
    /** The box in the head: this page's rows; what is ticked on another page stays. */
    togglePage: () => set(all ? [...ids].filter((id) => !onPage.includes(id)) : [...ids, ...onPage]),
    clear: () => set(NONE),
  };
}
export type Picks = ReturnType<typeof usePicks>;

/** Lies over the filter bar (its children) while rows are ticked, as on Products: the count and Export. */
export function PickBar(props: {
  picks: Picks;
  /** "Selected orders" */
  label: string;
  pending: boolean;
  onExport: () => void;
  children: ReactNode;
}) {
  const { picks } = props;
  const open = picks.ids.size > 0;
  return (
    <div className={styles.barSlot}>
      <div inert={open || undefined}>{props.children}</div>
      <div
        className={styles.bulkBar}
        role="region"
        aria-label={props.label}
        data-open={open || undefined}
        aria-hidden={open ? undefined : true}
        inert={!open || undefined}
      >
        <span className={styles.bulkCount}>{picks.ids.size} selected</span>
        <button type="button" className={styles.filterClear} onClick={picks.clear}>
          Clear selection
        </button>
        <span className={styles.bulkActions}>
          <ExportButton pending={props.pending} onClick={props.onExport} />
        </span>
      </div>
    </div>
  );
}

/** The head's tick box: every row of the page. */
export function PickHead({ picks }: { picks: Picks }) {
  return (
    <th scope="col" className={styles.checkCell}>
      <input
        type="checkbox"
        className={styles.check}
        aria-label="Select all shown"
        checked={picks.all}
        ref={(el) => {
          if (el) el.indeterminate = picks.ids.size > 0 && !picks.all;
        }}
        onChange={picks.togglePage}
      />
    </th>
  );
}

/** A row's tick box; a click beside it does not open the row. */
export function PickCell({ picks, id, name }: { picks: Picks; id: string; name: string }) {
  return (
    <td className={styles.checkCell} onClick={(event) => event.stopPropagation()}>
      <input
        type="checkbox"
        className={styles.check}
        aria-label={`Select ${name}`}
        checked={picks.ids.has(id)}
        onChange={() => picks.toggle(id)}
      />
    </td>
  );
}
