// Relative, so the unit tests (no path aliases) can load it.
import { variantNowCents } from "../../lib/pos/cart";
import type { PosItem, PosQuote, PosVariant } from "@/lib/pos/types";

/**
 * Catalogue helpers for the register. Weighed items (sold by weight or volume)
 * need scale entry, which arrives with the Store in Phase 5 (FR-P-05); until
 * then only unit-priced variants are sold here.
 */
export function variantSellable(v: PosVariant): boolean {
  return v.sold_by === "unit" && v.is_available && (v.stock === null || v.stock > 0);
}

export function unitVariants(item: PosItem): PosVariant[] {
  return item.variants.filter((v) => v.sold_by === "unit");
}

export function soldOut(item: PosItem): boolean {
  return !item.variants.some(variantSellable);
}

/** One sellable variant and nothing to choose: a tap adds it (UI_UX §3.6). */
export function addsDirectly(item: PosItem): boolean {
  return item.variants.length === 1 && item.modifier_groups.length === 0 && !soldOut(item);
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
} {
  const variants = unitVariants(item);
  const prices = variants.map(variantNowCents);
  const min = prices.length ? Math.min(...prices) : 0;
  const cheapest = variants.find((v) => variantNowCents(v) === min);
  const regular = cheapest ? Math.max(cheapest.price_cents, cheapest.compare_at_cents ?? 0) : 0;
  return {
    cents: min,
    from: new Set(prices).size > 1,
    compareAt: regular > min ? regular : null,
    offer: variants.find((v) => (v.offer_unit_discount_cents ?? 0) > 0)?.offer_label ?? null,
  };
}

/** The savings row of the totals: the code or the points that made it (ADR-079). */
export function savingLabel(quote: PosQuote): string {
  if (quote.code?.applied) return `Code ${quote.code.code}`;
  if (quote.reward) return `${quote.reward.points.toLocaleString("en-US")} points`;
  return "Discount";
}
