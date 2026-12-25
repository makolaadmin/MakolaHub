import { describe, expect, it } from "vitest";
import {
  itemsLabel,
  routeLabel,
  toTransfer,
  toTransferPage,
  transferCents,
  transferFrom,
  transfersHref,
} from "./transfers";

const rice = { name: "Basmati rice", size: "5 lb bag", unit: "each" };

describe("transfers", () => {
  it("names the way and the items", () => {
    expect(routeLabel({ from: "store", to: "kitchen" })).toBe("Store to Kitchen");
    expect(itemsLabel({ first: rice, items: 1 })).toBe("Basmati rice, 5 lb bag");
    expect(itemsLabel({ first: { ...rice, size: null }, items: 3 })).toBe("Basmati rice and 2 more");
  });

  it("adds up the cost only when every price is known", () => {
    expect(
      transferCents([
        { quantity: 2, unitCostCents: 500 },
        { quantity: 2.5, unitCostCents: 799 },
      ]),
    ).toBe(2998);
    expect(
      transferCents([
        { quantity: 2, unitCostCents: 500 },
        { quantity: 1, unitCostCents: null },
      ]),
    ).toBeNull();
    expect(transferCents([])).toBeNull();
  });

  it("keeps the filters in the address", () => {
    expect(transfersHref({})).toBe("/transfers");
    expect(transfersHref({ q: " rice ", from: "store", page: 1 })).toBe("/transfers?q=rice&from=store");
    expect(transfersHref({ from: null, page: 2 })).toBe("/transfers?page=2");
    expect(transferFrom("store")).toBe("store");
    expect(transferFrom("bar")).toBeNull();
  });

  it("reads the list, and every way stock may move", () => {
    const page = toTransferPage({
      sees_costs: true,
      total: 1,
      from: [{ outlet_id: "s", division: "store", to: [{ outlet_id: "k", division: "kitchen" }] }],
      rows: [
        {
          id: "t",
          at: "2026-12-24T12:00:00Z",
          from: "store",
          to: "kitchen",
          items: 2,
          first: rice,
          who: "Ama",
          undone: false,
          total_cents: null,
        },
      ],
    });
    expect(page.routes).toEqual([{ from: "store", fromOutletId: "s", to: "kitchen", toOutletId: "k" }]);
    expect(page.rows[0]).toMatchObject({ items: 2, first: rice, who: "Ama", totalCents: null });
  });

  it("reads one", () => {
    const transfer = toTransfer({
      id: "t",
      at: "2026-12-24T12:00:00Z",
      from: "store",
      to: "kitchen",
      who: "Ama",
      note: null,
      undone_at: null,
      can_undo: true,
      sees_costs: false,
      lines: [{ variant_id: "v", ...rice, quantity: "2.000", added: false, unit_cost_cents: null }],
    });
    expect(transfer).toMatchObject({ canUndo: true, seesCosts: false, undoneAt: null });
    expect(transfer.lines[0]).toMatchObject({ quantity: 2, added: false, unitCostCents: null });
  });
});
