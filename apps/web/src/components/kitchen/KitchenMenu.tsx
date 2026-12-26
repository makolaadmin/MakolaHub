import { cache } from "react";
import { notFound } from "next/navigation";
import {
  getModifierGroupsFor,
  listCategories,
  listDivisionCatalogue,
  listLiveBanners,
  type CatalogueCategory,
  type CatalogueItem,
  type MenuBanner,
  type ModifierGroup,
} from "@/lib/catalogue/catalogue";
import { AdvertPopup } from "@/components/adverts/Adverts";
import { listLiveAdverts } from "@/lib/adverts/adverts-server";
import { KitchenFrame } from "./KitchenFrame";
import { KitchenRegister } from "./KitchenRegister";

/** Read once per request. */
const loadMenu = cache(async function load(): Promise<{
  items: CatalogueItem[];
  categories: CatalogueCategory[];
  groups: Record<string, ModifierGroup[]>;
  banners: MenuBanner[];
}> {
  try {
    const [items, categories, banners] = await Promise.all([
      listDivisionCatalogue("kitchen"),
      listCategories("kitchen"),
      // A banner problem never hides the menu.
      listLiveBanners("kitchen").catch((error: unknown) => {
        console.error("kitchen: banners unavailable", error);
        return [];
      }),
    ]);
    const groups = await getModifierGroupsFor(items.map((i) => i.offeringId));
    return { items, categories, groups: Object.fromEntries(groups), banners };
  } catch (error) {
    // The page must render even if the catalogue cannot be read (it is also
    // prerendered at build time); it then shows an empty menu.
    console.error("kitchen: catalogue unavailable", error);
    return { items: [], categories: [], groups: {}, banners: [] };
  }
});

/** Sidebar categories: only those with products to show. */
function menuCategories(items: CatalogueItem[], categories: CatalogueCategory[]): CatalogueCategory[] {
  return categories.filter((c) => items.some((i) => i.categoryIds.includes(c.id)));
}

/**
 * The Kitchen customer menu: the dish categories beside the dishes (ADR-049), inside the
 * marketplace's header and footer (ADR-105). `openSlug` opens that dish, for /menu/<slug> links.
 */
export async function KitchenMenu({ openSlug }: { openSlug?: string }) {
  const [{ items, categories, groups, banners }, adverts] = await Promise.all([loadMenu(), listLiveAdverts("kitchen")]);
  if (openSlug && !items.some((i) => i.slug === openSlug)) notFound();
  return (
    <KitchenFrame>
      <KitchenRegister
        items={items}
        categories={menuCategories(items, categories)}
        groups={groups}
        banners={banners}
        flyers={adverts.flyers}
        openSlug={openSlug ?? null}
      />
      {/* Never over a dish opened from a link: one window at a time. */}
      {openSlug ? null : <AdvertPopup advert={adverts.popup} />}
    </KitchenFrame>
  );
}
