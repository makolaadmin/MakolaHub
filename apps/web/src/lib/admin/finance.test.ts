import { describe, expect, it } from "vitest";
import {
  backWords,
  clockWords,
  coverWords,
  difference,
  parsePayoutsQuery,
  parseRefundsQuery,
  parseTransactionsQuery,
  payoutsHref,
  refundsHref,
  returnWays,
  signedCents,
  toPayouts,
  toRefunds,
  toTransaction,
  transactionsCsvRows,
  transactionsHref,
} from "./finance";

describe("finance (ADR-113)", () => {
  it("says the days a deposit covers briefly", () => {
    expect(coverWords("2026-12-20", "2026-12-20")).toBe("Dec 20");
    expect(coverWords("2026-12-20", "2026-12-23")).toBe("Dec 20 – 23");
    expect(coverWords("2026-11-29", "2026-12-02")).toBe("Nov 29 – Dec 2");
    expect(coverWords("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 – Jan 2, 2027");
  });

  it("signs the difference, deposited less taken", () => {
    expect(difference({ amountCents: 14800, expectedCents: 15000 })).toBe(-200);
    expect(signedCents(-200)).toBe("−$2.00");
    expect(signedCents(150)).toBe("+$1.50");
    expect(signedCents(0)).toBe("$0.00");
  });

  it("keeps the way of paying and the page in the address, and nothing else", () => {
    expect(parsePayoutsQuery({ method: "cash", page: "3" })).toEqual({ method: "cash", page: 3 });
    expect(parsePayoutsQuery({ method: "card_online", page: "0" })).toEqual({ method: null, page: 1 });
    expect(payoutsHref({ method: null, page: 1 })).toBe("/payouts");
    expect(payoutsHref({ method: "check", page: 2 })).toBe("/payouts?method=check&page=2");
  });

  it("reads the database's answer, leaving out ways of paying it does not know", () => {
    const p = toPayouts({
      location: { id: "l", name: "Houston", today: "2026-12-24" },
      locations: [{ id: "l", name: "Houston" }],
      methods: [
        { method: "cash", waiting_cents: 1250, waiting_from: "2026-12-20", covered_to: null, month_cents: 0 },
        { method: "bitcoin", waiting_cents: 1 },
      ],
      deposits: [
        {
          id: "d",
          method: "cash",
          covers_from: "2026-12-18",
          covers_to: "2026-12-19",
          deposited_on: "2026-12-20",
          amount_cents: 900,
          expected_cents: "1000",
          reference: null,
          recorded_by: "Ama",
          created_at: "2026-12-20T15:00:00Z",
          voided_at: null,
        },
      ],
      total: 1,
    });
    expect(p.methods).toEqual([
      { method: "cash", waitingCents: 1250, waitingFrom: "2026-12-20", coveredTo: null, monthCents: 0 },
    ]);
    expect(p.deposits[0]).toMatchObject({ amountCents: 900, expectedCents: 1000, reference: null, voidedAt: null });
  });

  it("keeps the refunds' state, way and page in the address (ADR-114)", () => {
    expect(parseRefundsQuery({ state: "attention", way: "counter", page: "2" })).toEqual({
      state: "attention",
      way: "counter",
      page: 2,
    });
    expect(parseRefundsQuery({ state: "lost", way: "post", page: "-1" })).toEqual({ state: null, way: null, page: 1 });
    expect(refundsHref({ state: null, way: "online", page: 1 })).toBe("/refunds?way=online");
    expect(refundsHref({ state: null, way: null, page: 1 })).toBe("/refunds");
  });

  it("gives a counter payment back the same way or as cash, EBT SNAP only to the card", () => {
    expect(returnWays("check")).toEqual(["check", "cash"]);
    expect(returnWays("cash")).toEqual(["cash"]);
    expect(returnWays("ebt_snap")).toEqual(["ebt_snap"]);
    expect(backWords("check")).toBe("by check");
    expect(backWords("ebt_snap")).toBe("to the EBT card");
  });

  it("reads a refund, counter or online", () => {
    const page = toRefunds({
      overview: { attention: 1, attention_cents: 1200 },
      refunds: [
        { id: "a", provider: "counter", method: "cash", state: "done", amount_cents: 500 },
        { id: "b", provider: "stripe", method: "card_online", state: "weird" },
      ],
      total: 2,
    });
    expect(page.overview.attentionCents).toBe(1200);
    expect(page.refunds.map((r) => [r.way, r.state])).toEqual([
      ["counter", "done"],
      ["online", "canceled"],
    ]);
  });

  it("keeps the transactions' days, with the range chosen, and the filters in the address (ADR-116)", () => {
    const q = parseTransactionsQuery({ range: "7d", from: "2026-12-18", to: "2026-12-24", type: "refund", page: "2" });
    expect(q).toMatchObject({ range: "7d", from: "2026-12-18", to: "2026-12-24", type: "refund", page: 2 });
    expect(transactionsHref(q)).toBe("/transactions?range=7d&from=2026-12-18&to=2026-12-24&type=refund&page=2");
    // Days the wrong way round, or only one of them, mean today.
    expect(parseTransactionsQuery({ from: "2026-12-24", to: "2026-12-18" })).toMatchObject({
      range: "today",
      from: null,
      to: null,
    });
    expect(parseTransactionsQuery({ from: "2026-12-01", to: "2026-12-02" }).range).toBe("custom");
    expect(parseTransactionsQuery({ staff: "x", method: "pay_at_pickup" })).toMatchObject({
      staff: null,
      method: null,
    });
    expect(transactionsHref(parseTransactionsQuery({}))).toBe("/transactions");
  });

  it("keeps the search in the address, trimmed and at most 80 letters (0125)", () => {
    const q = parseTransactionsQuery({ q: "  #1042 ", page: "3" });
    expect(q.q).toBe("#1042");
    expect(transactionsHref(q)).toBe("/transactions?q=%231042&page=3");
    expect(parseTransactionsQuery({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseTransactionsQuery({ q: "   " }).q).toBe("");
    expect(transactionsHref({ ...q, q: "", page: 1 })).toBe("/transactions");
  });

  it("writes the location's clock as it is, whatever the browser's zone", () => {
    expect(clockWords("2026-12-24T14:05:09")).toBe("2:05 PM");
    expect(clockWords("")).toBe("");
  });

  it("gives the CSV signed dollars, the local day and time, and who", () => {
    const rows = transactionsCsvRows([
      toTransaction({
        kind: "refund",
        order_ref: "MK-261224-5217",
        divisions: ["kitchen", "store"],
        method: "cash",
        amount_cents: -405,
        at: "2026-12-24T14:05:00",
        by: "Ama",
        reason: "Cold",
      }),
      toTransaction({
        kind: "payment",
        channel: "online",
        method: "card_online",
        amount_cents: 3000,
        at: "2026-12-24T09:00:00",
      }),
    ]);
    expect(rows[1]).toEqual([
      "2026-12-24",
      "14:05",
      "MK-261224-5217",
      "Kitchen and Store",
      "Refund",
      "Cash",
      "Ama",
      -4.05,
      "Cold",
      "",
    ]);
    expect(rows[2]![6]).toBe("Online");
  });
});
