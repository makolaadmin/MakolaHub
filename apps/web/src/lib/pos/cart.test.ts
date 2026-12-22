import { describe, expect, it } from "vitest";
import { addLine, cartDivisions, lineFor, methodFor, orderPayload, replaceLine, setQuantity, toE164 } from "./cart";
import type { PosItem, PosOutlet } from "./types";

const jollof: PosItem = {
  offering_id: "o-jollof",
  division_location_id: "dl-k",
  division_id: "d-k",
  division_code: "kitchen",
  product_id: "p-jollof",
  name: "Jollof Rice",
  image_path: null,
  category_ids: [],
  is_featured: true,
  sort_order: 1,
  variants: [
    {
      variant_id: "v-reg",
      name: "Regular",
      is_default: true,
      sold_by: "unit",
      unit: "each",
      price_cents: 1200,
      compare_at_cents: null,
      offer_label: null,
      offer_unit_discount_cents: null,
      is_available: true,
      stock: null,
    },
    {
      variant_id: "v-lg",
      name: "Large",
      is_default: false,
      sold_by: "unit",
      unit: "each",
      price_cents: 1500,
      compare_at_cents: null,
      offer_label: null,
      offer_unit_discount_cents: null,
      is_available: true,
      stock: null,
    },
  ],
  modifier_groups: [
    {
      id: "g-protein",
      name: "Protein",
      min_select: 1,
      max_select: 1,
      options: [
        { id: "m-chicken", name: "Chicken", price_delta_cents: 0, is_default: true },
        { id: "m-goat", name: "Goat", price_delta_cents: 300, is_default: false },
      ],
    },
  ],
};

const water: PosItem = {
  ...jollof,
  offering_id: "o-water-s",
  division_location_id: "dl-s",
  division_id: "d-s",
  division_code: "store",
  product_id: "p-water",
  name: "Water",
  variants: [{ ...jollof.variants[0]!, variant_id: "v-water", price_cents: 100 }],
  modifier_groups: [],
};

const outlets: PosOutlet[] = [
  {
    id: "dl-k",
    division_id: "d-k",
    division_code: "kitchen",
    division_name: "Makola Kitchen",
    short_label: "K",
    methods: ["pickup"],
    prep_minutes_min: 15,
    prep_minutes_max: 30,
    open: true,
    can_override_cutoff: false,
    can_record_payment: true,
    can_void: false,
    slots: [],
  },
  {
    id: "dl-s",
    division_id: "d-s",
    division_code: "store",
    division_name: "Makola Store",
    short_label: "S",
    methods: ["counter_handover"],
    prep_minutes_min: 5,
    prep_minutes_max: 10,
    open: true,
    can_override_cutoff: false,
    can_record_payment: true,
    can_void: false,
    slots: [],
  },
];

describe("POS cart", () => {
  it("prices a line from the variant and its options, for display", () => {
    const line = lineFor({
      item: jollof,
      variantId: "v-lg",
      modifierIds: ["m-goat"],
      note: " no pepper ",
      quantity: 2,
    });
    expect(line.unitCents).toBe(1800);
    expect(line.variantName).toBe("Large");
    expect(line.modifierNames).toEqual(["Goat"]);
    expect(line.note).toBe("no pepper");
  });

  it("merges identical choices and keeps different ones apart", () => {
    const a = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-goat"], note: null, quantity: 1 });
    const b = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-goat"], note: null, quantity: 2 });
    const c = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-chicken"], note: null, quantity: 1 });
    const lines = addLine(addLine(addLine([], a), b), c);
    expect(lines.map((l) => l.quantity)).toEqual([3, 1]);
  });

  it("edits a line in place, merging when it now matches another", () => {
    const a = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-goat"], note: null, quantity: 1 });
    const c = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-chicken"], note: null, quantity: 1 });
    const edited = lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-chicken"], note: null, quantity: 2 });
    expect(replaceLine([a, c], a.key, edited)).toEqual([{ ...c, quantity: 3 }]);
    expect(setQuantity([a, c], a.key, 0)).toEqual([c]);
    expect(setQuantity([a], a.key, 500)[0]!.quantity).toBe(99);
  });

  it("hands Store items over at the counter on a walk-in sale, never on a phone order", () => {
    expect(methodFor(outlets[1]!, "pos")).toBe("counter_handover");
    expect(methodFor(outlets[1]!, "phone")).toBeNull();
    expect(methodFor(outlets[0]!, "phone")).toBe("pickup");
  });

  it("builds one group per division and sends no price", () => {
    const lines = [
      lineFor({ item: water, variantId: "v-water", modifierIds: [], note: null, quantity: 1 }),
      lineFor({ item: jollof, variantId: "v-reg", modifierIds: ["m-goat"], note: "extra stew", quantity: 2 }),
    ];
    expect(cartDivisions(lines)).toEqual(["kitchen", "store"]);
    const payload = orderPayload(lines, outlets, {
      locationId: "loc",
      orderType: "pos",
      customer: { name: "Ama", phone: "+17135550100" },
      pickupAt: { "d-k": "2026-12-21T18:00:00.000Z" },
      note: null,
      confirmAfterCutoff: false,
    });
    expect(payload.groups).toEqual([
      { division_id: "d-s", method: "counter_handover" },
      { division_id: "d-k", method: "pickup", scheduled_for: "2026-12-21T18:00:00.000Z" },
    ]);
    expect(payload.customer).toEqual({ name: "Ama", phone: "+17135550100" });
    expect(JSON.stringify(payload)).not.toMatch(/cents|price|total/);
  });

  it("prices a line after its offer, and sends a code or points, never both", () => {
    const sale: PosItem = {
      ...jollof,
      variants: [{ ...jollof.variants[0]!, offer_label: "Lunch deal", offer_unit_discount_cents: 200 }],
    };
    const line = lineFor({ item: sale, variantId: "v-reg", modifierIds: ["m-goat"], note: null, quantity: 1 });
    expect(line.unitCents).toBe(1300);
    const base = {
      locationId: "loc",
      orderType: "pos" as const,
      customer: { id: "c-1" },
      pickupAt: {},
      note: null,
      confirmAfterCutoff: false,
    };
    expect(orderPayload([line], outlets, { ...base, couponCode: "SAVE5", useReward: true })).toMatchObject({
      coupon_code: "SAVE5",
    });
    expect(orderPayload([line], outlets, { ...base, couponCode: "SAVE5", useReward: true })).not.toHaveProperty(
      "use_reward",
    );
    expect(orderPayload([line], outlets, { ...base, useReward: true })).toMatchObject({ use_reward: true });
  });

  it("reads US phone numbers as typed", () => {
    expect(toE164("(713) 555-0100")).toBe("+17135550100");
    expect(toE164("1 713 555 0100")).toBe("+17135550100");
    expect(toE164("+233 20 123 4567")).toBe("+233201234567");
    expect(toE164("555-01")).toBeNull();
  });
});
