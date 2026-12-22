import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { LocationDetails } from "./location-details";

/** The outlet's location details, or null when the database refuses (ADR-075). */
export async function getLocationDetails(
  client: StaffContext["client"],
  outletId: string,
): Promise<LocationDetails | null> {
  const { data, error } = await client.rpc("location_details", { p_division_location_id: outletId });
  return error || !data ? null : (data as unknown as LocationDetails);
}
