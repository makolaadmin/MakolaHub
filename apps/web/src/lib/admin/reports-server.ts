import "server-only";
import type { DivisionCode, WorkspaceInstance } from "@makola/config";
import type { StaffContext } from "@/lib/auth/staff";
import { divisionsWith } from "./division-server";
import { localToday } from "./order-dates";
import type { ReportHour, SalesReport } from "./reports";

type Instance = { division_id: string | null; location_id: string | null };

export interface ReportOutlet {
  id: string;
  timeZone: string;
  today: string;
}

/**
 * The division's outlet the caller works at: the first active one among their locations,
 * as Settings picks it (one outlet each today; a picker comes with the second). Its time
 * zone sets the local days.
 */
export async function divisionOutlet(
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

/** One outlet per division where the person holds the permission: what a page of both reads (ADR-093). */
export async function divisionOutlets(
  client: StaffContext["client"],
  instances: readonly WorkspaceInstance[],
  permission: string,
): Promise<(ReportOutlet & { division: DivisionCode })[]> {
  const divisions = await divisionsWith(instances, permission);
  const outlets = await Promise.all(
    divisions.map(async (division) => {
      const outlet = await divisionOutlet(
        client,
        instances.filter((i) => i.division_code === division),
      );
      return outlet ? { ...outlet, division } : null;
    }),
  );
  return outlets.filter((o) => o !== null);
}

export type ReportResult = { ok: true; report: SalesReport } | { ok: false; reason: "forbidden" | "failed" };

/**
 * api.sales_report_together: the database checks reports.view at every outlet and computes every
 * figure, for one outlet or for several added up (an order with two parts counts once). A report
 * about one day comes with its hours (api.sales_hours_together, ADR-120).
 */
export async function loadSalesReport(
  client: StaffContext["client"],
  outletIds: string[],
  from: string,
  to: string,
): Promise<ReportResult> {
  const [report, hours] = await Promise.all([
    client.rpc("sales_report_together", { p_outlet_ids: outletIds, p_from: from, p_to: to }),
    from === to ? client.rpc("sales_hours_together", { p_outlet_ids: outletIds, p_day: from }) : null,
  ]);
  const error = report.error ?? hours?.error;
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  const data = report.data as unknown as Omit<SalesReport, "hours">;
  return { ok: true, report: { ...data, hours: (hours?.data ?? []) as unknown as ReportHour[] } };
}
