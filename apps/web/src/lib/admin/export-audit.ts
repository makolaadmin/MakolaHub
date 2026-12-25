import type { ApiClient } from "@makola/auth/server";

/** The lists Admin exports (ADR-117, ADR-126), as the audit log names them (`export.<list>`). */
export type ExportList = "products" | "stock" | "customers" | "orders" | "assets" | "transactions" | "reports";

/** The filters as the page shows them: a few plain values, empty ones left out. */
export type ExportFilters = Readonly<Record<string, string | number | boolean | null | undefined>>;

export const EXPORT_NOT_RECORDED = "The export could not be recorded, so no file was made. Try again.";

/**
 * Writes an export to the audit log before its file is handed over (ADR-126 §3): which list,
 * how many rows, the filters. The database checks that the caller may read the list.
 * False when it could not be written: the export then stops.
 */
export async function auditExport(
  client: ApiClient,
  list: ExportList,
  rows: number,
  filters: ExportFilters = {},
): Promise<boolean> {
  const kept = Object.fromEntries(
    Object.entries(filters)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => [k.slice(0, 40), typeof v === "string" ? v.slice(0, 200) : v]),
  );
  const { error } = await client.rpc("note_export", {
    p: { list, rows: Math.max(0, Math.trunc(rows)), filters: kept },
  });
  return !error;
}
