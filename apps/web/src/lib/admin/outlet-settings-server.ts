import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { OutletSettings } from "./outlet-settings";

type Instance = { division_id: string | null; location_id: string | null };

/**
 * The division's outlet the caller works at (the first of their locations there; a
 * caller with every location gets the first outlet) and its settings, or null when
 * the database refuses (FORBIDDEN without settings.view or orders.view there).
 */
export async function divisionOutletSettings(
  client: StaffContext["client"],
  instances: readonly Instance[],
): Promise<OutletSettings | null> {
  const divisionId = instances.find((i) => i.division_id)?.division_id;
  if (!divisionId) return null;
  const locationIds = instances.map((i) => i.location_id).filter((id): id is string => Boolean(id));
  let query = client
    .schema("public")
    .from("division_locations")
    .select("id")
    .eq("division_id", divisionId)
    .eq("is_active", true);
  if (locationIds.length) query = query.in("location_id", locationIds);
  const { data: outlet } = await query.order("id").limit(1).maybeSingle();
  if (!outlet) return null;
  const { data, error } = await client.rpc("outlet_settings", { p_division_location_id: outlet.id });
  return error ? null : (data as unknown as OutletSettings);
}
