/**
 * What a size costs now, and the price struck through beside it (ADR-079). The menu,
 * the dish sheet and the cart use these; the order is still priced by the database
 * (api.quote_cart / api.place_order), which applies the same offer.
 */
export interface PricedVariant {
  readonly priceCents: number;
  readonly compareAtCents: number | null;
  /** The best offer's saving on one unit (0 without an offer). */
  readonly offerCents: number;
}

/** The price of one unit after its offer. */
export function nowCents(variant: PricedVariant): number {
  return Math.max(0, variant.priceCents - variant.offerCents);
}

/**
 * The price shown struck through: with an offer, the regular price (the higher of the
 * price and its "was" price); without one, the sale's "was" price. Null when there is
 * nothing to strike through.
 */
export function wasCents(variant: PricedVariant): number | null {
  const regular = Math.max(variant.priceCents, variant.compareAtCents ?? 0);
  if (variant.offerCents > 0) return regular;
  return regular > variant.priceCents ? regular : null;
}
