"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { auditFilters, type AuditEntry, type AuditFilters } from "./audit";
import { loadAuditLog } from "./audit-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The next 50 entries of the audit log, after the last one shown (M3.7, ADR-080). */
export async function moreAuditEntries(
  filters: AuditFilters,
  before: { at: string; id: string },
): Promise<{ ok: true; entries: AuditEntry[]; more: boolean } | { ok: false; error: string }> {
  if (!UUID.test(before.id) || Number.isNaN(Date.parse(before.at))) return { ok: false, error: "Reload the page." };
  const { context } = await requireWorkspace("admin.platform");
  const clean = auditFilters({
    area: filters.area ?? undefined,
    staff: filters.staffId ?? undefined,
    from: filters.from ?? undefined,
    to: filters.to ?? undefined,
  });
  const result = await loadAuditLog(context.client, clean, before);
  if (!result.ok) return { ok: false, error: "The audit log could not be loaded." };
  return { ok: true, entries: result.log.entries, more: result.log.more };
}
