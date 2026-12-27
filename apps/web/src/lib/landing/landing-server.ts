import "server-only";
import { cache } from "react";
import { createEphemeralClient } from "@makola/auth/supabase";
import { getAppUrl } from "@makola/config";
import { listCategories, listOnlineCatalogue, productImageUrl } from "@/lib/catalogue/catalogue";
import { ORIGINAL_LANDING, toLanding, type Landing, type LandingCategory, type Places } from "./landing";

/** The landing page as set in Admin (api.landing_page, any visitor), once per request; null when it cannot be read. */
export const loadLanding = cache(async (): Promise<Landing | null> => {
  try {
    const { data, error } = await createEphemeralClient().rpc("landing_page");
    if (error) throw new Error(error.message);
    return toLanding(data);
  } catch (error) {
    console.error("landing: settings unavailable", error);
    return null;
  }
});

/** The same for a visitor's page, which never fails because of it. */
export const getLanding = async (): Promise<Landing> => (await loadLanding()) ?? ORIGINAL_LANDING;

export function landingPlaces(): Places {
  return {
    market: getAppUrl("landing"),
    kitchen: getAppUrl("kitchen"),
    store: getAppUrl("store"),
    pictures: productImageUrl("landing/x")!.slice(0, -"landing/x".length),
  };
}

/** The categories visitors see, the Kitchen's then the Store's, or null when they cannot be read. */
export const landingCategories = cache(async (): Promise<LandingCategory[] | null> => {
  try {
    const [items, kitchen, store] = await Promise.all([
      listOnlineCatalogue(),
      listCategories("kitchen"),
      listCategories("store"),
    ]);
    return [...kitchen, ...store].map((c) => {
      const own = items.filter((i) => i.categoryIds.includes(c.id));
      return {
        key: `${c.division}/${c.slug}`,
        name: c.name,
        photo: c.imageUrl,
        itemPhoto: own.find((i) => i.imageUrl)?.imageUrl ?? null,
        stocked: own.length > 0,
      };
    });
  } catch (error) {
    console.error("landing: catalogue unavailable", error);
    return null;
  }
});
