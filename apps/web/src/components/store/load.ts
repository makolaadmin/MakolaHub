import "server-only";
import { cache } from "react";
import {
  listCategories,
  listDivisionCatalogue,
  listLiveBanners,
  type CatalogueCategory,
  type CatalogueItem,
  type MenuBanner,
} from "@/lib/catalogue/catalogue";

/** A category on the Store's site, with what its tile shows. */
export interface StoreCategory extends CatalogueCategory {
  /** Its own photo (0091), else the first of its products with a photo; null shows its initial. */
  readonly tileUrl: string | null;
  readonly count: number;
}

export interface StoreData {
  readonly items: CatalogueItem[];
  /** Only categories with something to show, in shop order. */
  readonly categories: StoreCategory[];
  readonly banners: MenuBanner[];
}

/**
 * The Store's catalogue (ADR-101), read once per request: every page of the site
 * uses it for the header's categories. Public data, read with no session.
 */
export const loadStore = cache(async (): Promise<StoreData> => {
  try {
    const [items, categories, banners] = await Promise.all([
      listDivisionCatalogue("store"),
      listCategories("store"),
      // A banner problem never hides the shop.
      listLiveBanners("store").catch((error: unknown) => {
        console.error("store: banners unavailable", error);
        return [];
      }),
    ]);
    const shown = categories
      .map((category) => {
        const own = items.filter((i) => i.categoryIds.includes(category.id));
        return {
          ...category,
          tileUrl: category.imageUrl ?? own.find((i) => i.imageUrl)?.imageUrl ?? null,
          count: own.length,
        };
      })
      .filter((c) => c.count > 0);
    return { items, categories: shown, banners };
  } catch (error) {
    // The page must render even if the catalogue cannot be read; it then shows an empty shop.
    console.error("store: catalogue unavailable", error);
    return { items: [], categories: [], banners: [] };
  }
});

/** The products of one category, in shop order. */
export function inCategory(items: readonly CatalogueItem[], categoryId: string): CatalogueItem[] {
  return items.filter((i) => i.categoryIds.includes(categoryId));
}

/** The first of the product's categories that the site shows: its breadcrumb. */
export function homeCategory(item: CatalogueItem, categories: readonly StoreCategory[]): StoreCategory | null {
  return categories.find((c) => item.categoryIds.includes(c.id)) ?? null;
}
