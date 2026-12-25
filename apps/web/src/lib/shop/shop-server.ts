import "server-only";
import { cache } from "react";
import { createEphemeralClient } from "@makola/auth/supabase";
import { isDivisionCode } from "@/lib/catalogue/paths";
import { FALLBACK_SHOP, toShop, type Shop } from "./shop";

/**
 * The shop's phone, address and hours (ADR-107), read with the publishable key: columns
 * any visitor may read. Once per request. A page never fails because of it.
 */
export const getShop = cache(async (): Promise<Shop> => {
  try {
    const { data, error } = await createEphemeralClient()
      .schema("public")
      .from("locations")
      .select(
        `phone_e164, address_line1, address_line2, city, region, postal_code, timezone,
         division_locations (
           is_active,
           divisions (code),
           division_location_hours (weekday, opens_at, closes_at),
           division_location_special_hours (date, is_closed, opens_at, closes_at)
         )`,
      )
      .eq("is_active", true)
      // Past special days are of no use to a visitor; a day's margin covers every time zone.
      .gte(
        "division_locations.division_location_special_hours.date",
        new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
      )
      .order("created_at")
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return FALLBACK_SHOP;
    const { division_locations: outlets, ...location } = data;
    return toShop({
      ...location,
      outlets: outlets.flatMap((o) =>
        o.is_active && isDivisionCode(o.divisions.code)
          ? [
              {
                division: o.divisions.code,
                hours: o.division_location_hours,
                special: o.division_location_special_hours,
              },
            ]
          : [],
      ),
    });
  } catch (error) {
    console.error("shop: details unavailable", error);
    return FALLBACK_SHOP;
  }
});
