import "server-only";
import { createEphemeralClient } from "@makola/auth/supabase";
import type { StaffContext } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { NO_ADVERTS, toAdverts, toLiveAdverts, type Adverts, type LiveAdverts } from "./adverts";

const urlOf = (path: string) => productImageUrl(path) ?? "";

/** Adverts for Admin (api.adverts: promotions.view anywhere). */
export async function loadAdverts(
  client: StaffContext["client"],
): Promise<{ ok: true; adverts: Adverts } | { ok: false; reason: "forbidden" | "failed" }> {
  const { data, error } = await client.rpc("adverts");
  if (error || !data) {
    return { ok: false, reason: error?.message.startsWith("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  }
  return { ok: true, adverts: toAdverts(data as Record<string, unknown>, urlOf) };
}

/** What a page shows now (api.live_adverts, any visitor). An advert never breaks the page: on a problem, none. */
export async function listLiveAdverts(place: "landing" | "kitchen"): Promise<LiveAdverts> {
  try {
    const { data, error } = await createEphemeralClient().rpc("live_adverts", { p_place: place });
    if (error) throw new Error(error.message);
    return toLiveAdverts(data as Record<string, unknown> | null, urlOf);
  } catch (error) {
    console.error(`adverts: unavailable on ${place}`, error);
    return NO_ADVERTS;
  }
}
