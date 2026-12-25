import { describe, expect, it } from "vitest";
import type { PosItem, PosQuote, PosVariant } from "@/lib/pos/types";
import { addsDirectly, displayPrice, savingLabel, soldOut, searchRank, topCategories } from "./catalogue";

const size = (over: Partial<PosVariant>): PosVariant => ({
  variant_id: "v",
  name: "Regular",
  is_default: true,
  sold_by: "unit",
  unit: "each",
  price_cents: 1200,
  compare_at_cents: null,
  offer_label: null,
  offer_unit_discount_cents: null,
  is_available: true,
  barcode: null,
  stock: null,
  ...over,
});

const item = (variants: PosVariant[]): PosItem => ({
  offering_id: "o",
  division_location_id: "dl",
  division_id: "d",
  division_code: "kitchen",
  product_id: "p",
  name: "Jollof Rice",
  image_path: null,
  category_ids: [],
  is_featured: false,
  sort_order: 1,
  variants,
  modifier_groups: [],
});

describe("register tile prices (ADR-079)", () => {
  it("shows the price after the offer, the regular price struck through and the offer's label", () => {
    expect(displayPrice(item([size({ offer_label: "Lunch deal", offer_unit_discount_cents: 300 })]))).toEqual({
      cents: 900,
      from: false,
      compareAt: 1200,
      offer: "Lunch deal",
      unit: null,
    });
  });

  it("keeps a sale's was price without an offer, and nothing to strike through otherwise", () => {
    expect(displayPrice(item([size({ compare_at_cents: 1500 })])).compareAt).toBe(1500);
    expect(displayPrice(item([size({})]))).toEqual({
      cents: 1200,
      from: false,
      compareAt: null,
      offer: null,
      unit: null,
    });
  });

  it("starts from the cheapest size after offers", () => {
    const price = displayPrice(
      item([
        size({ variant_id: "a", price_cents: 1000 }),
        size({ variant_id: "b", price_cents: 1400, offer_label: "Big deal", offer_unit_discount_cents: 600 }),
      ]),
    );
    expect(price).toMatchObject({ cents: 800, from: true, compareAt: 1400, offer: "Big deal" });
  });

  it("prices loose weight per lb, and an item with packs by its packs (ADR-088)", () => {
    const loose = size({
      variant_id: "w",
      name: "Per lb",
      sold_by: "weight",
      unit: "lb",
      price_cents: 899,
      stock: 20.5,
    });
    expect(displayPrice(item([loose]))).toMatchObject({ cents: 899, from: false, unit: "lb" });
    expect(displayPrice(item([loose, size({ price_cents: 1500 })]))).toMatchObject({ cents: 1500, unit: null });
    // It can be sold, but never by a bare tap: the weight comes first.
    expect(soldOut(item([loose]))).toBe(false);
    expect(addsDirectly(item([loose]))).toBe(false);
    expect(addsDirectly(item([size({})]))).toBe(true);
  });

  it("names the savings row after the code or the points", () => {
    const quote: PosQuote = {
      subtotal_cents: 0,
      discount_cents: 0,
      offers_cents: 0,
      code: null,
      reward: null,
      tax_cents: 0,
      fee_cents: 0,
      total_cents: 0,
      snap_eligible_cents: 0,
    };
    expect(savingLabel({ ...quote, code: { code: "SAVE5", applied: true, amount_cents: 500 } })).toBe("Code SAVE5");
    expect(savingLabel({ ...quote, reward: { points: 1000, amount_cents: 500 } })).toBe("1,000 points");
    expect(savingLabel(quote)).toBe("Discount");
  });
});

describe("searchRank", () => {
  it("puts names that start with the words typed first, so Enter adds the likely one", () => {
    const names = ["Beef Fried Rice", "Licorice", "Rice and Beans"];
    expect([...names].sort((a, b) => searchRank(a, "rice") - searchRank(b, "rice"))).toEqual([
      "Rice and Beans",
      "Beef Fried Rice",
      "Licorice",
    ]);
  });
});

describe("the rail's categories", () => {
  const list = (codes: string) => [...codes].map((d, i) => ({ id: `${d}${i}`, division_code: d }));
  const ids = (codes: string) => topCategories(list(codes)).map((c) => c.id);

  it("keeps the first five of one division, in their order", () => {
    expect(ids("kkkkkkk")).toEqual(["k0", "k1", "k2", "k3", "k4"]);
    expect(ids("ss")).toEqual(["s0", "s1"]);
  });

  it("shares the five between two divisions, each division's together", () => {
    expect(ids("kkkkkkssss")).toEqual(["k0", "k1", "k2", "s6", "s7"]);
    expect(ids("kkkkkks")).toEqual(["k0", "k1", "k2", "k3", "s6"]);
  });
});
