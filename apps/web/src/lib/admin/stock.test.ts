import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatQuantity,
  historyTab,
  mergeMovements,
  parseQuantity,
  stockHistoryPath,
  stockPath,
  stockState,
  toStockLevels,
  type StockMovement,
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

  it("opens Stock history on the tab asked for, else on All (ADR-092)", () => {
    expect(historyTab("sold").kind).toBe("sale");
    expect(historyTab(undefined).kind).toBeNull();
    expect(historyTab("bogus").label).toBe("All");
  });

  it("keeps the division and the tab in the address, without the defaults (ADR-093)", () => {
    expect(stockPath("all")).toBe("/stock");
    expect(stockPath("store")).toBe("/stock?show=store");
    expect(stockHistoryPath("all", "all")).toBe("/stock/history");
    expect(stockHistoryPath("kitchen", "sold")).toBe("/stock/history?show=kitchen&kind=sold");
    expect(stockHistoryPath("all", "bogus")).toBe("/stock/history");
  });

  describe("both divisions' changes as one list (ADR-093)", () => {
    // Changes at seconds of one minute, newest first, read three at a time as the database reads 50.
    const at = (s: number) => `2026-12-22T10:00:${String(s).padStart(2, "0")}.5+00:00`;
    const outlet = (name: string, seconds: number[]) =>
      seconds.map((s, i) => ({ id: `${name}${i}@${s}`, at: at(s) }) as StockMovement);
    const page = (rows: StockMovement[], before?: string) => {
      const left = rows.filter((m) => !before || m.at < before);
      return { rows: left.slice(0, 3), more: left.length >= 3 };
    };
    const readAll = (kitchen: StockMovement[], store: StockMovement[]) => {
      const seen: string[] = [];
      for (let before: string | undefined, more = true, n = 0; more && n < 30; n++) {
        const list = mergeMovements([
          { division: "kitchen", ...page(kitchen, before) },
          { division: "store", ...page(store, before) },
        ]);
        seen.push(...list.rows.map((m) => m.id));
        before = list.rows.at(-1)?.at ?? before;
        more = list.more;
      }
      return seen;
    };

    it("lists every change once, newest first, however the pages fall", () => {
      const kitchen = outlet("k", [59, 58, 50, 49, 48, 20, 10, 9]);
      const store = outlet("s", [57, 40, 39, 38, 37, 36, 35, 5]);
      const seen = readAll(kitchen, store);
      expect(new Set(seen).size).toBe(16);
      expect(seen).toHaveLength(16);
      const seconds = seen.map((id) => Number(id.split("@")[1]));
      expect(seconds).toEqual([...seconds].sort((a, b) => b - a));
    });

    it("skips nothing when one order's items fall across a page's end", () => {
      const seen = readAll(outlet("k", [59, 58, 57, 57, 30]), outlet("s", [57, 12]));
      expect([...seen].sort()).toEqual(["k0@59", "k1@58", "k2@57", "k3@57", "k4@30", "s0@57", "s1@12"]);
    });
  });
});
