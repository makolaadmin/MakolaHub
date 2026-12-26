"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { customersCsv } from "./customer-export";
import { CUSTOMERS_PER_PAGE, listQuery, listType, type CustomerRow } from "./customers";
import { listCustomers, staffTimeZone } from "./customers-server";
import { auditExport, EXPORT_NOT_RECORDED } from "./export-audit";
import { localToday } from "./order-dates";
import type { ExportResult } from "./product-export-actions";

/** At most this many customers in one file; a larger list is narrowed by the search first. */
const MOST = 10_000;

/**
 * Customers → Export (ADR-126). Names, emails and phone numbers leave the system in it, so only a
 * manager (customers.manage) may take the list away; others read it on the page.
 */
export async function exportCustomers(input: {
  query: string;
  blocked: boolean;
  type: string | null;
  /** The customers ticked in the list. */
  ids: readonly string[];
}): Promise<ExportResult> {
  const { context, instances } = await requireWorkspace(["admin.kitchen", "admin.store"]);
  const query = listQuery(input.query);
  const type = listType(input.type);
  const picked = new Set(input.ids);
  const rows: CustomerRow[] = [];
  for (let page = 1; page <= MOST / CUSTOMERS_PER_PAGE; page++) {
    const list = await listCustomers(context.client, query, input.blocked === true, page, type);
    if (!list) return { ok: false, error: "The customers could not be exported. Try again." };
    if (!list.can_manage) return { ok: false, error: "Only a manager can export customers." };
    rows.push(...list.customers.filter((c) => picked.has(c.id)));
    if (rows.length >= picked.size || page * CUSTOMERS_PER_PAGE >= list.total) break;
  }
  const filters = { search: query, blocked: input.blocked === true ? "blocked only" : null, type };
  if (!(await auditExport(context.client, "customers", rows.length, filters))) {
    return { ok: false, error: EXPORT_NOT_RECORDED };
  }
  const timeZone = await staffTimeZone(context.client, instances);
  return { ok: true, csv: customersCsv(rows, timeZone), filename: `customers-${localToday(timeZone)}.csv` };
}
