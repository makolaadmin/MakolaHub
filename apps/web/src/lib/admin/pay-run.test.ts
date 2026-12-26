import { describe, expect, it } from "vitest";
import { leftOn, spread, toPayRun } from "./pay-run";

describe("the pay run (ADR-134)", () => {
  it("spreads one payment over the invoices oldest first, as the database does", () => {
    const invoices = [
      { id: "b", receivedAt: "2026-12-20T10:00:00Z", leftCents: 2000 },
      { id: "a", receivedAt: "2026-12-19T10:00:00Z", leftCents: 3000 },
      { id: "c", receivedAt: "2026-12-21T10:00:00Z", leftCents: 500 },
    ];
    expect(Object.fromEntries(spread(4000, invoices))).toEqual({ a: 3000, b: 1000, c: 0 });
    expect(Object.fromEntries(spread(5500, invoices))).toEqual({ a: 3000, b: 2000, c: 500 });
    expect(Object.fromEntries(spread(-5, invoices))).toEqual({ a: 0, b: 0, c: 0 });
  });

  it("knows what is left only once the total is", () => {
    expect(leftOn({ totalCents: null, paidCents: 0 })).toBeNull();
    expect(leftOn({ totalCents: 5000, paidCents: 2000 })).toBe(3000);
  });

  it("reads what api.pay_run returns, without the money for those who do not pay", () => {
    const run = toPayRun({
      can_pay: false,
      counts: { to_pay: 0, missing: 1, checks: 1 },
      suppliers: [],
      missing: [
        {
          id: "d",
          received_at: "2026-12-20T10:00:00Z",
          outlet_id: "o",
          supplier: "Farm",
          division: "store",
          who: "Ama",
        },
      ],
      checks: [
        {
          id: "k",
          paid_on: "2026-12-24",
          reference: "1001",
          supplier: "Farm",
          invoices: 2,
          amount_cents: null,
          who: "Kofi",
        },
      ],
    });
    expect(run.counts).toEqual({ toPay: 0, missing: 1, checks: 1 });
    expect(run.missing[0]).toMatchObject({ division: "store", outletId: "o" });
    expect(run.checks[0]).toMatchObject({ amountCents: null, invoices: 2, reference: "1001" });
  });
});
