import type { DivisionCode } from "@makola/config";

/**
 * The words that differ between the Kitchen and the Store in Admin (M5.1, ADR-083).
 * Both divisions share the same pages; only these change.
 */
export interface DivisionWords {
  readonly name: string;
  /** What it sells, in a sentence. */
  readonly item: string;
  readonly items: string;
  /** A product's variant: a size of a dish, a pack of a grocery item. */
  readonly size: string;
  readonly sizes: string;
  /** Where its products are, after a count: "20 products on the Kitchen menu". */
  readonly place: string;
}

export const DIVISION_WORDS: Record<DivisionCode, DivisionWords> = {
  kitchen: {
    name: "Kitchen",
    item: "dish",
    items: "dishes",
    size: "size",
    sizes: "sizes",
    place: "on the Kitchen menu",
  },
  store: { name: "Store", item: "product", items: "products", size: "pack", sizes: "packs", place: "in the Store" },
};

export function isDivision(value: unknown): value is DivisionCode {
  return value === "kitchen" || value === "store";
}
