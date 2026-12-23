// Relative, so the unit tests (no path aliases) can load it.
import { variantNowCents, weighedIn } from "../../lib/pos/cart";
import type { PosItem, PosQuote, PosVariant } from "@/lib/pos/types";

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
