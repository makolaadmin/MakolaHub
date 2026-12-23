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

/** What a page that lists both divisions shows (ADR-093): both together, or one of them. */
export type Show = "all" | DivisionCode;

/** The choice a `?show=` value names; everything for none, or for a division the person does not see. */
export function showOf(value: unknown, divisions: readonly DivisionCode[]): Show {
  if (divisions.length < 2) return "all";
  return divisions.find((d) => d === value) ?? "all";
}
