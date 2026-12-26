import { describe, expect, it } from "vitest";
import {
  appliesText,
  codeLimitsText,
  datesText,
  fromLocalInput,
  parseCount,
  parseMoney,
  savingText,
  toLocalInput,
  toPromotions,
  toRewardProgram,
  type Offer,
} from "./promotions";

describe("promotions in words", () => {
  it("says what a saving is", () => {
    expect(savingText("percent", 20)).toBe("20% off");
    expect(savingText("amount", 250)).toBe("$2.50 off");
  });

  it("says what an offer is for", () => {
    const offer = { appliesTo: "categories", categoryIds: ["a", "b"], offeringIds: [] } as unknown as Offer;
    const categories = [
      { id: "a", name: "Grill" },
      { id: "b", name: "Rice" },
    ];
    expect(appliesText(offer, categories)).toBe("Grill, Rice");
    expect(appliesText({ ...offer, appliesTo: "all" }, categories)).toBe("All dishes");
    expect(appliesText({ ...offer, appliesTo: "dishes", offeringIds: ["x"] }, categories)).toBe("1 dish");
  });

  it("says a code's limits", () => {
    const code = { minOrderCents: 2000, maxUses: 5, uses: 2, usesPerCustomer: 1 };
    expect(codeLimitsText(code as never)).toBe("Min $20.00 · 2 of 5 used");
    expect(codeLimitsText({ minOrderCents: 0, maxUses: null, uses: 0, usesPerCustomer: null } as never)).toBe("0 used");
  });

  it("says the dates in the business's time zone", () => {
    expect(datesText(null, null)).toBe("Always");
    expect(datesText("2026-03-07T12:00:00Z", null)).toBe("From Mar 7");
    // 03:00Z on 9 Mar is still 8 Mar in Chicago.
    expect(datesText(null, "2026-03-09T03:00:00Z")).toBe("Until Mar 8");
    expect(datesText("2026-03-07T12:00:00Z", "2026-03-10T12:00:00Z")).toBe("Mar 7 – Mar 10");
  });
});

describe("promotion form values", () => {
  it("reads money", () => {
    expect(parseMoney("12.99")).toBe(1299);
    expect(parseMoney("$5")).toBe(500);
    expect(parseMoney("5.5")).toBe(550);
    expect(parseMoney("5.555")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
  });

  it("reads counts", () => {
    expect(parseCount("")).toBeNull();
    expect(parseCount("12")).toBe(12);
    expect(parseCount("1.5")).toBeNaN();
  });

  it("round-trips a local date input", () => {
    const iso = "2026-03-07T18:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput("")).toBeNull();
    expect(toLocalInput(null)).toBe("");
  });

  it("reads api.promotions", () => {
    const promotions = toPromotions({
      division: { id: "d1", name: "Kitchen" },
      can_manage: true,
      offers: [],
      codes: [
        {
          id: "c1",
          code: "SAVE5",
          kind: "amount",
          value: 500,
          min_order_cents: 2000,
          max_uses: null,
          uses_per_customer: 1,
          is_active: true,
          state: "live",
          uses: 3,
          locked: true,
        },
      ],
      banners: [],
      categories: [],
      dishes: [],
    });
    expect(promotions.canManage).toBe(true);
    expect(promotions.codes[0]).toMatchObject({ code: "SAVE5", maxUses: null, usesPerCustomer: 1, locked: true });
  });

  it("reads the one rewards programme (ADR-135)", () => {
    const program = toRewardProgram({
      is_active: false,
      points_per_dollar: 1,
      reward_points: 100,
      reward_value_cents: 500,
      members: 3,
      points_out: 240,
      can_manage: false,
    });
    expect(program).toEqual({
      isActive: false,
      pointsPerDollar: 1,
      rewardPoints: 100,
      rewardValueCents: 500,
      members: 3,
      pointsOut: 240,
      canManage: false,
    });
  });
});
