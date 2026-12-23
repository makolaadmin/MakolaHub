import type { DivisionCode } from "./paths";

/**
 * The words that differ between the Kitchen's and the Store's customer sites (M5.2,
 * ADR-084). Both use the same frame, tiles and cart; only these change.
 */
export interface ShopWords {
  /** Under the Makola wordmark. */
  readonly sublabel: string;
  readonly homeLabel: string;
  /** The page's heading, for screen readers. */
  readonly title: string;
  /** Heading and name of the sidebar's category list. */
  readonly heading: string;
  /** Name of the product area. */
  readonly region: string;
  readonly search: string;
  readonly noMatch: string;
  readonly noFavorites: string;
  readonly unavailable: string;
  readonly cartEmpty: string;
  /** What a variant is: a size of a dish, a pack of a grocery item. */
  readonly size: string;
  readonly add: string;
  /** The shortcut to the other division's site. */
  readonly otherSite: string;
}

export const SHOP_WORDS: Record<DivisionCode, ShopWords> = {
  kitchen: {
    sublabel: "Deli",
    homeLabel: "Makola Deli, menu home",
    title: "Makola Kitchen menu",
    heading: "Menu",
    region: "Dishes",
    search: "Search dishes",
    noMatch: "No dishes match.",
    noFavorites: "No favorites yet. Tap the heart on a dish to save it here.",
    unavailable: "The menu is not available right now. Please check back soon.",
    cartEmpty: "Tap a dish to start the order.",
    size: "Size",
    add: "Add to Order",
    otherSite: "Groceries",
  },
  store: {
    sublabel: "Store",
    homeLabel: "Makola Store, home",
    title: "Makola Store groceries",
    heading: "Shop",
    region: "Groceries",
    search: "Search groceries",
    noMatch: "No groceries match.",
    noFavorites: "No favorites yet. Tap the heart on a product to save it here.",
    unavailable: "Nothing is available online right now. Please check back soon.",
    cartEmpty: "Tap a product to start the order.",
    size: "Pack",
    add: "Add to Cart",
    otherSite: "Restaurant",
  },
};

/** A division in a sentence or over its part of an order. */
export const PART_NAME: Record<DivisionCode, string> = { kitchen: "Kitchen", store: "Groceries" };

interface Sellable {
  readonly division: DivisionCode;
  readonly variants: readonly { readonly variantId: string; readonly name: string }[];
}

/**
 * The size or pack to name beside a product: always when there is a choice, and for
 * groceries also when there is one pack ("5 lb bag"), unless it was never named.
 */
export function variantLabel(item: Sellable, variantId: string): string | null {
  const variant = item.variants.find((v) => v.variantId === variantId);
  if (!variant) return null;
  if (item.variants.length > 1) return variant.name;
  return item.division === "store" && variant.name !== "Regular" ? variant.name : null;
}

export interface ShopSection<Item> {
  /** Category id; null gathers what is in no category. */
  readonly id: string | null;
  readonly name: string;
  readonly items: readonly Item[];
  readonly total: number;
}

/** Below this many products one plain grid reads better than a page of short rows. */
export const SECTIONS_FROM = 25;

/**
 * A big shop's home: a short pick from each category, in category order, with the
 * products in no category last. Null while the shop is small: one plain grid.
 */
export function shopSections<Item extends { readonly categoryIds: readonly string[] }>(
  items: readonly Item[],
  categories: readonly { readonly id: string; readonly name: string }[],
  pick: number,
): ShopSection<Item>[] | null {
  if (items.length < SECTIONS_FROM || categories.length < 2) return null;
  const section = (id: string | null, name: string, own: readonly Item[]) => ({
    id,
    name,
    items: own.slice(0, pick),
    total: own.length,
  });
  const known = new Set(categories.map((c) => c.id));
  return [
    ...categories.map((c) =>
      section(
        c.id,
        c.name,
        items.filter((i) => i.categoryIds.includes(c.id)),
      ),
    ),
    section(
      null,
      "More",
      items.filter((i) => !i.categoryIds.some((id) => known.has(id))),
    ),
  ].filter((s) => s.total > 0);
}
