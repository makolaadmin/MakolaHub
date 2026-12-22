import { describe, expect, it } from "vitest";
import { nowCents, wasCents } from "./pricing";

describe("offer prices", () => {
  it("shows the plain price with nothing struck through", () => {
    const v = { priceCents: 1299, compareAtCents: null, offerCents: 0 };
    expect([nowCents(v), wasCents(v)]).toEqual([1299, null]);
  });

  it("strikes through a sale's was price", () => {
    const v = { priceCents: 1299, compareAtCents: 1499, offerCents: 0 };
    expect([nowCents(v), wasCents(v)]).toEqual([1299, 1499]);
  });

  it("takes an offer off and strikes through the price", () => {
    const v = { priceCents: 1099, compareAtCents: null, offerCents: 220 };
    expect([nowCents(v), wasCents(v)]).toEqual([879, 1099]);
  });

  it("with a sale and a bigger offer, strikes through the regular price", () => {
    // 20% of the regular 14.99 is 3.00 → 11.99, below the 12.99 sale: the saving is 1.00.
    const v = { priceCents: 1299, compareAtCents: 1499, offerCents: 100 };
    expect([nowCents(v), wasCents(v)]).toEqual([1199, 1499]);
  });

  it("never goes below zero", () => {
    expect(nowCents({ priceCents: 150, compareAtCents: null, offerCents: 200 })).toBe(0);
  });
});
