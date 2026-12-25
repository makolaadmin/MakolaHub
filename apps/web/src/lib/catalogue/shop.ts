import type { DivisionCode } from "./paths";

/** The words of an item's window: a dish has sizes and joins an order, a grocery item has packs and joins the cart. */
export interface ShopWords {
  /** What a variant is: a size of a dish, a pack of a grocery item. */
  readonly size: string;
  readonly add: string;
}

export const SHOP_WORDS: Record<DivisionCode, ShopWords> = {
  kitchen: { size: "Size", add: "Add to Order" },
  store: { size: "Pack", add: "Add to Cart" },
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
