import { describe, expect, it } from "vitest";
import type { PaymentsAttention } from "@/lib/admin/orders";
import { showOf } from "../../../lib/admin/division";
import { mergeAttention, ordersPath } from "./orders-view";

describe("One Orders list for the Kitchen and the Store (ADR-093)", () => {
  it("shows everything unless a division the person sees is asked for", () => {
    expect(showOf("store", ["kitchen", "store"])).toBe("store");
    expect(showOf(null, ["kitchen", "store"])).toBe("all");
    expect(showOf("bogus", ["kitchen", "store"])).toBe("all");
    // One division: nothing to choose, whatever the address says.
    expect(showOf("store", ["kitchen"])).toBe("all");
    expect(showOf("kitchen", ["kitchen"])).toBe("all");
  });

  it("keeps the choice and the day in the address, without the defaults", () => {
    expect(ordersPath("all")).toBe("/orders");
    expect(ordersPath("store")).toBe("/orders?show=store");
    expect(ordersPath("all", "2026-12-21")).toBe("/orders?date=2026-12-21");
    expect(ordersPath("kitchen", "2026-12-21")).toBe("/orders?show=kitchen&date=2026-12-21");
  });

  it("lists a mixed order's refund once, and keeps two refunds of one order", () => {
    const item = (order_id: string, group_id: string, amount_cents: number) =>
      ({ kind: "refund", order_id, group_id, amount_cents }) as PaymentsAttention["items"][number];
    const outlet = (job_stalled: boolean, items: PaymentsAttention["items"]) =>
      ({ job_stalled, items }) as PaymentsAttention;
    const merged = mergeAttention([
      outlet(false, [item("mixed", "k", 500), item("mixed", "k", 700)]),
      outlet(true, [item("mixed", "s", 500), item("mixed", "s", 700), item("groceries", "s2", 300)]),
    ]);
    expect(merged.items.map((i) => [i.group_id, i.amount_cents])).toEqual([
      ["k", 500],
      ["k", 700],
      ["s2", 300],
    ]);
    expect(merged.job_stalled).toBe(true);
  });
});
