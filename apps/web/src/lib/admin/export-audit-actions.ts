"use server";

import { requireStaff } from "@/lib/auth/staff";
import { auditExport, EXPORT_NOT_RECORDED, type ExportFilters, type ExportList } from "./export-audit";

const BUILT_IN_THE_BROWSER: readonly ExportList[] = ["stock", "orders", "reports"];

/**
 * For the lists whose file the browser makes from rows already on the page (Stock, Orders,
 * Reports): the export is written to the audit log first, and the file is made only after.
 */
export async function recordExport(input: {
  list: ExportList;
  rows: number;
  filters?: ExportFilters;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!BUILT_IN_THE_BROWSER.includes(input.list) || !Number.isFinite(input.rows)) {
    return { ok: false, error: "Reload the page and try again." };
  }
  const context = await requireStaff();
  const filters = input.filters && typeof input.filters === "object" ? input.filters : {};
  return (await auditExport(context.client, input.list, input.rows, filters))
    ? { ok: true }
    : { ok: false, error: EXPORT_NOT_RECORDED };
}
