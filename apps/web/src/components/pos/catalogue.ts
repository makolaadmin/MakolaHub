// Relative, so the unit tests (no path aliases) can load it.
import { lineFor, variantNowCents, weighedIn, type PosCartLine } from "../../lib/pos/cart";
import { findCode } from "../../lib/pos/checkout";
import type { DivisionCode, PosCategory, PosItem, PosQuote, PosVariant } from "@/lib/pos/types";

/** Catalogue helpers for the register. Items sold by weight ask for it in the options dialog (ADR-088). */
export function variantSellable(v: PosVariant): boolean {
  return v.is_available && (v.stock === null || v.stock > 0);
}

/** What the tile's price is for: the packs, or the price per lb when there are none. */
function pricedVariants(item: PosItem): PosVariant[] {
  const packs = item.variants.filter((v) => weighedIn(v) === null);
  return packs.length ? packs : [...item.variants];
}

export function soldOut(item: PosItem): boolean {
  return !item.variants.some(variantSellable);
}

/** One sellable variant, nothing to choose and nothing to weigh: a tap adds it (UI_UX §3.6). */
export function addsDirectly(item: PosItem): boolean {
  return (
    item.variants.length === 1 &&
    weighedIn(item.variants[0]!) === null &&
    item.modifier_groups.length === 0 &&
    !soldOut(item)
  );
}

/**
 * The tile's price: the cheapest size after its offer, the regular price struck through
 * beside it (or a sale's "was" price), and the offer's label for the badge (ADR-079).
 */
export function displayPrice(item: PosItem): {
  cents: number;
  from: boolean;
  compareAt: number | null;
  offer: string | null;
  /** "lb" when the price is per lb. */
  unit: string | null;
} {
  const variants = pricedVariants(item);
  const prices = variants.map(variantNowCents);
  const min = prices.length ? Math.min(...prices) : 0;
  const cheapest = variants.find((v) => variantNowCents(v) === min);
  const regular = cheapest ? Math.max(cheapest.price_cents, cheapest.compare_at_cents ?? 0) : 0;
  return {
    cents: min,
    from: new Set(prices).size > 1,
    compareAt: regular > min ? regular : null,
    offer: variants.find((v) => (v.offer_unit_discount_cents ?? 0) > 0)?.offer_label ?? null,
    unit: cheapest ? weighedIn(cheapest) : null,
  };
}

/** The savings row of the totals: the code or the points that made it (ADR-079). */
export function savingLabel(quote: PosQuote): string {
  if (quote.code?.applied) return `Code ${quote.code.code}`;
  if (quote.reward) return `${quote.reward.points.toLocaleString("en-US")} points`;
  return "Discount";
}

/** How well a name answers the search: it starts with it, one of its words does, or it only contains it. */
export function searchRank(name: string, term: string): number {
  const text = name.toLowerCase();
  if (text.startsWith(term)) return 0;
  return text.split(/[\s(+-]+/).some((word) => word.startsWith(term)) ? 1 : 2;
}

/**
 * The rail's categories (owner request, 2026-12-22): five at most, in Admin's order. With both
 * divisions showing they take turns, so neither is left out; the rest are found by searching.
 */
export function topCategories<T extends { readonly division_code: string }>(categories: readonly T[], max = 5): T[] {
  const turns = new Map<string, number>();
  const turnOf = new Map<T, number>();
  for (const c of categories) {
    const turn = turns.get(c.division_code) ?? 0;
    turnOf.set(c, turn);
    turns.set(c.division_code, turn + 1);
  }
  const kept = new Set([...categories].sort((a, b) => turnOf.get(a)! - turnOf.get(b)!).slice(0, max));
  return categories.filter((c) => kept.has(c));
}

export interface MenuFilter {
  readonly division: "all" | DivisionCode;
  readonly category: string;
  readonly search: string;
}

/**
 * The menu as it is shown: by division and category, or by a search that also finds a category's
 * name (the rail lists only five). Sold-out items go last, the best match first.
 */
export function menuItems<Item extends PosItem>(
  items: readonly Item[],
  categories: readonly PosCategory[],
  { division, category, search }: MenuFilter,
): Item[] {
  const term = search.trim().toLowerCase();
  const named = new Set(term ? categories.filter((c) => c.name.toLowerCase().includes(term)).map((c) => c.id) : []);
  const byName = (i: PosItem) => i.name.toLowerCase().includes(term);
  const rank = (i: PosItem) => (byName(i) ? searchRank(i.name, term) : 3);
  return items
    .filter((i) => division === "all" || i.division_code === division)
    .filter((i) => category === "all" || i.category_ids.includes(category))
    .filter((i) => !term || byName(i) || i.category_ids.some((id) => named.has(id)))
    .sort(
      (a, b) =>
        Number(soldOut(a)) - Number(soldOut(b)) ||
        (term ? rank(a) - rank(b) : 0) ||
        Number(b.is_featured) - Number(a.is_featured) ||
        a.sort_order - b.sort_order ||
        a.name.localeCompare(b.name),
    );
}

/** What a barcode or a product code asks for: add it, choose first (options, or a weight), or say why not. */
export function readCode<Item extends PosItem>(
  items: readonly Item[],
  code: string,
): { readonly line: PosCartLine } | { readonly choose: Item } | { readonly problem: string } {
  const found = findCode(items, code);
  if (!found) return { problem: `No item has the barcode ${code}.` };
  const { item, variant } = found;
  if (!variantSellable(variant)) return { problem: `${item.name} is sold out.` };
  if (item.modifier_groups.length || variant.sold_by !== "unit") return { choose: item };
  return { line: lineFor({ item, variantId: variant.variant_id, modifierIds: [], note: null, quantity: 1 }) };
}
