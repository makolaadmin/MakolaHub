import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { LocationDetails } from "./location-details";
import { getTaxRates } from "./tax-server";
import type { TaxRates } from "./tax";
import { adminColor, type AdminColor } from "./color";
import { payCodeImages } from "../pay-codes";

export interface PlatformSettingsData {
  /** An active outlet of the location: `api.location_details` names the location by one. */
  readonly outletId: string;
  readonly details: LocationDetails;
  readonly tillsRegistered: boolean;
  /** A manager approves the stock tablet's counts (ADR-156). */
  readonly countsApproved: boolean;
  readonly tax: TaxRates | null;
  readonly color: AdminColor;
  /** The Zelle code customers scan at the till, or null. */
  readonly zelleCode: string | null;
}

/** What the divisions share (ADR-107): the first active location, or null when the database refuses. */
export async function getPlatformSettings(client: StaffContext["client"]): Promise<PlatformSettingsData | null> {
  const { data: location } = await client
    .schema("public")
    .from("locations")
    .select("id, require_registered_pos_terminal, stock_counts_need_approval, division_locations!inner (id)")
    .eq("is_active", true)
    .eq("division_locations.is_active", true)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  const outletId = location?.division_locations[0]?.id;
  if (!location || !outletId) return null;
  const [details, tax, codes, settings] = await Promise.all([
    client.rpc("location_details", { p_division_location_id: outletId }),
    getTaxRates(client),
    client.rpc("pay_codes", { p_location_id: location.id }),
    client.schema("public").from("platform_settings").select("admin_color").maybeSingle(),
  ]);
  if (details.error || !details.data || codes.error || settings.error) return null;
  return {
    outletId,
    details: details.data as unknown as LocationDetails,
    tillsRegistered: location.require_registered_pos_terminal,
    countsApproved: location.stock_counts_need_approval,
    tax,
    color: adminColor(settings.data?.admin_color),
    zelleCode: payCodeImages(codes.data).Zelle ?? null,
  };
}
