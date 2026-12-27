import "server-only";
import { cache } from "react";
import {
  listBrands,
  listCategories,
  listDivisionCatalogue,
  listLiveBanners,
  type CatalogueBrand,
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

/** A brand on the Store's site, with what its tile shows. */
export interface StoreBrand extends CatalogueBrand {
  /** The first of its products with a photo, for a brand with no logo yet. */
  readonly photoUrl: string | null;
  readonly count: number;
}

export interface StoreData {
  readonly items: CatalogueItem[];
  /** Only categories with something to show, in shop order. */
  readonly categories: StoreCategory[];
  /** Only brands that are shown and have something here, A to Z. */
  readonly brands: StoreBrand[];
  readonly banners: MenuBanner[];
}

/**
 * The Store's catalogue (ADR-101), read once per request: every page of the site
 * uses it for the header's categories. Public data, read with no session.
 */
export const loadStore = cache(async (): Promise<StoreData> => {
  try {
    const [items, categories, makers, banners] = await Promise.all([
      listDivisionCatalogue("store"),
      listCategories("store"),
      // A brand problem never hides the shop.
      listBrands("store").catch((error: unknown) => {
        console.error("store: brands unavailable", error);
        return [];
      }),
      // Nor does a banner problem.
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
    const byBrand = new Map<string, CatalogueItem[]>();
    for (const item of items) if (item.brand) byBrand.set(item.brand, [...(byBrand.get(item.brand) ?? []), item]);
    const brands = makers.flatMap((brand) => {
      const own = byBrand.get(brand.name);
      return own ? [{ ...brand, photoUrl: own.find((i) => i.imageUrl)?.imageUrl ?? null, count: own.length }] : [];
    });
    return { items, categories: shown, brands, banners };
  } catch (error) {
    // The page must render even if the catalogue cannot be read; it then shows an empty shop.
    console.error("store: catalogue unavailable", error);
    return { items: [], categories: [], brands: [], banners: [] };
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
