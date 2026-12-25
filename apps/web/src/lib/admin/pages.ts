/** Page numbers under Admin's long lists (UI_UX §4.6a); pure, unit-tested. */

/**
 * The numbers to show; null is a gap ("…"). Up to seven pages are all shown. Beyond that there
 * are always seven places, so the arrows stay where they are while you page through.
 */
export function pageItems(page: number, pages: number): readonly (number | null)[] {
  if (pages <= 7) return Array.from({ length: Math.max(pages, 0) }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, null, pages];
  if (page >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, null, page - 1, page, page + 1, null, pages];
}

/** A list's page from its address: 1, 2, … */
export function listPage(raw: unknown): number {
  const n = typeof raw === "string" && /^\d{1,4}$/.test(raw) ? Number(raw) : 1;
  return Math.max(1, n);
}

/** The last page, when the one asked for is past it (an old link, or fewer rows since); else null. */
export function pastEnd(page: number, size: number, total: number): number | null {
  const last = Math.max(1, Math.ceil(total / size));
  return page > last ? last : null;
}

const count = new Intl.NumberFormat("en-US");

/** "51–100 of 1,149" */
export function pageRange(page: number, size: number, total: number): string {
  const first = (page - 1) * size + 1;
  return `${count.format(first)}–${count.format(Math.min(page * size, total))} of ${count.format(total)}`;
}
