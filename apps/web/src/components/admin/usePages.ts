"use client";

import { useState } from "react";

/** Rows on a page of Admin's lists. */
export const ROWS_PER_PAGE = 50;

/**
 * Pages of a list the browser already holds (UI_UX §4.6a): `<Pager {...pager} />` shows them.
 * `filters` is what the list was narrowed by; when it changes, the first page shows again.
 */
export function usePages<T>(all: readonly T[], filters = "", size = ROWS_PER_PAGE) {
  const [at, setAt] = useState({ filters, page: 1 });
  if (at.filters !== filters) setAt({ filters, page: 1 });
  const last = Math.max(1, Math.ceil(all.length / size));
  const page = at.filters === filters ? Math.min(at.page, last) : 1;
  return {
    rows: all.slice((page - 1) * size, page * size),
    toFirst: () => setAt({ filters, page: 1 }),
    pager: { page, size, total: all.length, onPage: (to: number) => setAt({ filters, page: to }) },
  };
}
