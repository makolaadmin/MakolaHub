/**
 * Reads a list page by page until a page comes back short (audit MAK-005, ADR-139):
 * Admin → Orders and its export must hold every part of the chosen day, not the
 * first page. Rows are kept once by id (a part placed while paging can push one
 * row onto the next page). `complete` is false only when `maxPages` full pages
 * were read and more may exist, so the page can say the list is cut.
 */
export async function readAllPages<T extends { readonly id: string }>(
  fetchPage: (offset: number, limit: number) => Promise<readonly T[]>,
  pageSize: number,
  maxPages: number,
): Promise<{ rows: T[]; complete: boolean }> {
  const seen = new Map<string, T>();
  for (let page = 0; page < maxPages; page++) {
    const rows = await fetchPage(page * pageSize, pageSize);
    for (const row of rows) if (!seen.has(row.id)) seen.set(row.id, row);
    if (rows.length < pageSize) return { rows: [...seen.values()], complete: true };
  }
  return { rows: [...seen.values()], complete: false };
}
