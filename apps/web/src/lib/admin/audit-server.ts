import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { toAuditLog, type AuditFilters, type AuditLog } from "./audit";

export type AuditResult = { ok: true; log: AuditLog } | { ok: false; reason: "forbidden" | "failed" };

/**
 * api.audit_log: the database checks audit.view (the admin, with the authenticator code),
 * filters and pages. `before` is the last entry shown, to page back from.
 */
export async function loadAuditLog(
  client: StaffContext["client"],
  filters: AuditFilters,
  before?: { at: string; id: string },
): Promise<AuditResult> {
  const { data, error } = await client.rpc("audit_log", {
    p: {
      ...(filters.area ? { area: filters.area } : {}),
      ...(filters.staffId ? { staff_id: filters.staffId } : {}),
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
      ...(before ? { before_at: before.at, before_id: before.id } : {}),
    },
  });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, log: toAuditLog(data as Record<string, unknown>) };
}
