import { describe, expect, it } from "vitest";
import {
  costDiffers,
  leftOf,
  lineCents,
  orderAsText,
  orderCents,
  orderFilter,
  ordersHref,
  toExpectedOrders,
  toOrder,
} from "./purchase-orders";

const raw = {
  id: "o1",
  number: "PO-0007",
  version: 2,
  status: "part",
  outlet_id: "a0c1",
  division: "kitchen",
  expected_on: "2026-12-26",
  note: "Before noon",
  can_order: true,
  sees_costs: true,
  supplier: { id: "s1", name: "Accra Foods", phone: "" },
  lines: [
    {
      id: "1",
      variant_id: "v1",
      name: "Sobolo",
      size: "16 oz",
      unit: "each",
      quantity: 24,
      received: 20,
      unit_cost_cents: 110,
      invoice_cost_cents: 125,
    },
    {
      id: "2",
      variant_id: null,
      name: "Goat meat",
      size: null,
      unit: "lb",
      quantity: 2.5,
      received: 0,
      unit_cost_cents: 333,
    },
  ],
};

describe("a purchase order (ADR-115)", () => {
  const order = toOrder(raw);

  it("reads what the database returns", () => {
    expect(order.supplier.phone).toBeNull();
    expect(order.lines.map(leftOf)).toEqual([4, 2.5]);
    expect(order.canReceive).toBe(false);
    expect(order.lines[1]!.invoiceCostCents).toBeNull();
  });

  it("adds up as the database does, and only when every cost is known", () => {
    expect(lineCents(2.5, 333)).toBe(833);
    expect(orderCents(order.lines)).toBe(2640 + 833);
    expect(orderCents([...order.lines, { quantity: 1, unitCostCents: null }])).toBeNull();
    expect(orderCents([])).toBeNull();
  });

  it("never says less than nothing is still to come", () => {
    expect(leftOf({ quantity: 3, received: 5 })).toBe(0);
    expect(leftOf({ quantity: 0.3, received: 0.1 })).toBe(0.2);
  });

  it("notices another price only when both are known", () => {
    expect(costDiffers(110, 125)).toBe(true);
    expect(costDiffers(110, 110)).toBe(false);
    expect(costDiffers(null, 125)).toBe(false);
    expect(costDiffers(110, null)).toBe(false);
  });

  it("is a message without costs", () => {
    const text = orderAsText(order, {
      name: "Makola Kitchen",
      address: "9051 West Bellfort Ave, Houston",
      phone: null,
    });
    expect(text).toBe(
      "Makola Kitchen: order PO-0007\nTo: Accra Foods\nFor: Dec 26, 2026\n\n24 x Sobolo, 16 oz\n2.5 lb Goat meat\n\nBefore noon\n\nDeliver to: 9051 West Bellfort Ave, Houston",
    );
    expect(text).not.toContain("$");
  });

  it("keeps the list's filters in its address", () => {
    expect(ordersHref({})).toBe("/purchase-orders");
    expect(ordersHref({ q: " accra ", status: "open", show: "store", page: 2 })).toBe(
      "/purchase-orders?q=accra&status=open&show=store&page=2",
    );
    expect(orderFilter("nonsense")).toBe("all");
  });

  it("gives Receive items what is left", () => {
    expect(
      toExpectedOrders(
        [{ id: "o1", number: "PO-0007", supplier_id: "s1", lines: [{ ...raw.lines[0], left: 4 }] }],
        "kitchen",
      ),
    ).toEqual([
      {
        id: "o1",
        number: "PO-0007",
        supplierId: "s1",
        division: "kitchen",
        lines: [{ variantId: "v1", name: "Sobolo", size: "16 oz", unit: "each", left: 4 }],
      },
    ]);
  });
});
