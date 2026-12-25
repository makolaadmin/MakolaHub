import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatQuantity,
  historyTab,
  parseQuantity,
  stockHistoryPath,
  stockPath,
  stockState,
  toStockLevels,
} from "./stock";

describe("stock (ADR-080)", () => {
  it("says where an item stands", () => {
    const keeps = "tracked_allow_negative" as const;
    expect(stockState({ onHand: -2, lowStockAt: 5, mode: keeps })).toBe("below_zero");
    expect(stockState({ onHand: 0, lowStockAt: null, mode: "tracked" })).toBe("out");
    // A keep-selling item at zero is still on sale: none left, not sold out.
    expect(stockState({ onHand: 0, lowStockAt: null, mode: keeps })).toBe("none_left");
    expect(stockState({ onHand: 5, lowStockAt: 5, mode: "tracked" })).toBe("low");
    expect(stockState({ onHand: 6, lowStockAt: 5, mode: "tracked" })).toBe("in_stock");
    expect(stockState({ onHand: 1, lowStockAt: null, mode: keeps })).toBe("in_stock");
  });

  it("writes quantities and changes as people do", () => {
    expect(formatQuantity(12)).toBe("12");
    expect(formatQuantity(1.5)).toBe("1.5");
    expect(formatQuantity(-3)).toBe("−3");
    expect(formatChange(12)).toBe("+12");
    expect(formatChange(-2)).toBe("−2");
    expect(formatQuantity(20.5, "lb")).toBe("20.5 lb");
    expect(formatChange(-1.35, "lb")).toBe("−1.35 lb");
  });

  it("reads typed quantities", () => {
    expect(parseQuantity("24")).toBe(24);
    expect(parseQuantity(" 1,200 ")).toBe(1200);
    expect(parseQuantity("0.25")).toBe(0.25);
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("1.2345")).toBeNull();
    expect(parseQuantity("200000")).toBeNull();
    expect(parseQuantity("")).toBeNull();
  });

  it("reads the levels, defaulting a missing level to zero", () => {
    const levels = toStockLevels({
      outlet_id: "o",
      can_receive: true,
      can_adjust: false,
      items: [{ offering_id: "x", variant_id: "v", name: "Water", size: null, mode: "tracked", on_hand: null }],
    });
    expect(levels.items[0]).toMatchObject({ onHand: 0, lowStockAt: null, mode: "tracked" });
    expect(levels.canAdjust).toBe(false);
  });

  it("opens the history on the kind asked for, else on every change (ADR-092)", () => {
    expect(historyTab("sold").kind).toBe("sale");
    expect(historyTab(undefined).kind).toBeNull();
    expect(historyTab("bogus").label).toBe("All changes");
  });

  it("keeps the division and the open history in the address (ADR-093, ADR-112)", () => {
    expect(stockPath("all")).toBe("/stock");
    expect(stockPath("store")).toBe("/stock?show=store");
    expect(stockHistoryPath("all", "all")).toBe("/stock?history=all");
    expect(stockHistoryPath("kitchen", "sold")).toBe("/stock?show=kitchen&history=sold");
    expect(stockHistoryPath("all", "bogus")).toBe("/stock?history=all");
  });
});
