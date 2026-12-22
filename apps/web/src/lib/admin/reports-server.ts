import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { localToday } from "./order-dates";
import type { SalesReport } from "./reports";

type Instance = { division_id: string | null; location_id: string | null };

export interface ReportOutlet {
  id: string;
  timeZone: string;
  today: string;
}

/**
 * The Kitchen outlet the caller reports on: the first active Kitchen outlet among their
 * locations, as Settings picks it (one Kitchen today; an outlet picker comes with the
 * second). Its time zone sets the local days.
 */
export async function kitchenReportOutlet(
  client: StaffContext["client"],
  instances: readonly Instance[],
): Promise<ReportOutlet | null> {
  const divisionId = instances.find((i) => i.division_id)?.division_id;
  if (!divisionId) return null;
  const locationIds = instances.map((i) => i.location_id).filter((id): id is string => Boolean(id));
  let query = client
    .schema("public")
    .from("division_locations")
    .select("id, locations(timezone)")
    .eq("division_id", divisionId)
    .eq("is_active", true);
  if (locationIds.length) query = query.in("location_id", locationIds);
  const { data } = await query.order("id").limit(1).maybeSingle();
  if (!data) return null;
  const location = data.locations as { timezone: string } | { timezone: string }[] | null;
  const timeZone = (Array.isArray(location) ? location[0]?.timezone : location?.timezone) ?? "UTC";
  return { id: data.id, timeZone, today: localToday(timeZone) };
}

export type ReportResult = { ok: true; report: SalesReport } | { ok: false; reason: "forbidden" | "failed" };

/** api.sales_report: the database checks reports.view at the outlet and computes every figure. */
export async function loadSalesReport(
  client: StaffContext["client"],
  outletId: string,
  from: string,
  to: string,
): Promise<ReportResult> {
  const { data, error } = await client.rpc("sales_report", {
    p_division_location_id: outletId,
    p_from: from,
    p_to: to,
  });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, report: data as unknown as SalesReport };
}
