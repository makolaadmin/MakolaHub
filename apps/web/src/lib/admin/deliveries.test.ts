import { describe, expect, it } from "vitest";
import { itemByCode, matchItems, newId, parseMoney, toDeliveries, toDelivery } from "./deliveries";
import { toStockLevels } from "./stock";

const { items } = toStockLevels({
  outlet_id: "o",
  items: [
    {
      offering_id: "1",
      variant_id: "a",
      name: "Malta Guinness",
      size: "330 ml",
      mode: "tracked",
      barcode: "036000291452",
    },
    { offering_id: "2", variant_id: "b", name: "Malta Guinness", size: "Case", mode: "tracked", sku: "MG-24" },
    { offering_id: "3", variant_id: "c", name: "Palm oil", size: null, mode: "tracked" },
  ],
});

describe("deliveries (ADR-112)", () => {
  it("finds an item by its barcode or its SKU, whole", () => {
    expect(itemByCode(items, " 036000291452 ")?.variantId).toBe("a");
    expect(itemByCode(items, "mg-24")?.variantId).toBe("b");
    expect(itemByCode(items, "0360")).toBeUndefined();
    expect(itemByCode(items, "")).toBeUndefined();
  });

  it("offers items whose name or size has every word", () => {
    expect(matchItems(items, "malta").map((i) => i.variantId)).toEqual(["a", "b"]);
    expect(matchItems(items, "case malt").map((i) => i.variantId)).toEqual(["b"]);
    expect(matchItems(items, "malta", 1)).toHaveLength(1);
    expect(matchItems(items, "  ")).toEqual([]);
  });

  it("reads typed dollars", () => {
    expect(parseMoney("$1,250.5")).toBe(125050);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("0")).toBe(0);
    expect(parseMoney("12.345")).toBeUndefined();
    expect(parseMoney("-4")).toBeUndefined();
  });

  it("makes ids the database takes", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(newId());
  });

  it("reads a list, without money for those who do not pay", () => {
    const row = { id: "d", received_at: "2026-12-24T18:00:00Z", division: "store", items: 3, who: "Kofi" };
    expect(toDeliveries({ total: 1, rows: [row] }).rows[0]).toMatchObject({
      division: "store",
      items: 3,
      status: null,
      totalCents: null,
      invoiceNumber: null,
    });
  });

  it("reads one, and says which items are not in the stock list", () => {
    const delivery = toDelivery({
      id: "d",
      supplier: "Accra Foods",
      total_cents: 9000,
      paid_cents: "4000",
      status: "part_paid",
      can_pay: true,
      files: ["deliveries/o/1.webp"],
      lines: [
        { id: "m", name: "Palm oil", quantity: "2.5", unit: "lb", unit_cost_cents: null, in_stock: true },
        { id: "x", name: "Onions", quantity: 1, in_stock: false },
      ],
      payments: [{ id: "p", amount_cents: 4000, method: "check", paid_on: "2026-12-24", reference: "101", who: "Ama" }],
    });
    expect(delivery).toMatchObject({ paidCents: 4000, canPay: true, canCancel: false, note: null });
    expect(delivery.lines.map((l) => [l.quantity, l.unit, l.unitCostCents, l.inStock])).toEqual([
      [2.5, "lb", null, true],
      [1, "each", null, false],
    ]);
  });
});
