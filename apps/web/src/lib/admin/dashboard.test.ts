import { describe, expect, it } from "vitest";
import {
  attentionItems,
  bestSellers,
  changeOf,
  comingUp,
  dueAt,
  firstName,
  greeting,
  orderFigures,
  outletLine,
  periodOf,
  soFarBefore,
  soFarLastWeek,
  stockCounts,
  wallClock,
  weekStart,
} from "./dashboard";
import type { OrderRow } from "./orders";
import type { ReportItem } from "./reports";

const TZ = "America/Chicago";
// Thursday 24 December 2026, 5:30 PM in Houston (23:30 UTC).
const NOW = new Date("2026-12-24T23:30:00Z");

function row(over: Partial<OrderRow>): OrderRow {
  return {
    id: "g1",
    label: "1001-K",
    division_code: "kitchen",
    division_location_id: "o1",
    method: "pickup",
    status: "pending",
    hold_reason: null,
    scheduled_for: null,
    version: 1,
    total_cents: 1000,
    prep_estimate_minutes: 20,
    accepted_at: null,
    ready_at: null,
    items: [],
    order_id: "a1",
    order_ref: "MK-1",
    display_number: "1001",
    channel: "online",
    placed_at: "2026-12-24T23:00:00Z",
    contact_name: "Ama",
    customer_note: null,
    other_groups: 0,
    payment_status: "pending",
    unknown_at: null,
    ...over,
  };
}

describe("the Dashboard's clock and words (ADR-125)", () => {
  it("reads the shop's own date, weekday and minute", () => {
    expect(wallClock(NOW, TZ)).toEqual({ date: "2026-12-24", weekday: 4, minute: 17 * 60 + 30 });
  });

  it("greets by the hour, and by the first name", () => {
    expect(greeting(9 * 60)).toBe("Good morning");
    expect(greeting(12 * 60)).toBe("Good afternoon");
    expect(greeting(17 * 60)).toBe("Good evening");
    expect(firstName("  Ama  Mensah ")).toBe("Ama");
  });
});

describe("sales against the same day last week", () => {
  it("adds up only the hours last week had begun by now", () => {
    const hours = [
      { starts_at: "2026-12-17T22:00:00Z", net_cents: 500 },
      { starts_at: "2026-12-17T23:00:00Z", net_cents: 300 },
      { starts_at: "2026-12-18T00:00:00Z", net_cents: 900 },
    ];
    expect(soFarLastWeek(hours, NOW)).toBe(800);
  });

  it("says up, down or the same, and nothing when last week had nothing", () => {
    expect(changeOf(1120, 1000)).toEqual({ direction: "up", percent: 12 });
    expect(changeOf(900, 1000)).toEqual({ direction: "down", percent: 10 });
    expect(changeOf(1000, 1000)).toEqual({ direction: "same", percent: 0 });
    expect(changeOf(500, 0)).toEqual({ direction: "up", percent: null });
    expect(changeOf(0, 0)).toEqual({ direction: "same", percent: null });
  });
});

describe("this week and this month, against the same days last time", () => {
  it("starts the week on Monday", () => {
    expect(weekStart("2026-12-24")).toBe("2026-12-21");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
  });

  it("sets this week against last week: its whole days, then today's match up to now", () => {
    expect(periodOf("week", "2026-12-24")).toEqual({
      from: "2026-12-21",
      to: "2026-12-24",
      before: { from: "2026-12-14", fullTo: "2026-12-16", partial: "2026-12-17" },
    });
    // On a Monday there are no whole days before today's match.
    expect(periodOf("week", "2026-12-21").before).toEqual({
      from: "2026-12-14",
      fullTo: "2026-12-13",
      partial: "2026-12-14",
    });
  });

  it("sets this month against the same days of last month", () => {
    expect(periodOf("month", "2026-12-24")).toEqual({
      from: "2026-12-01",
      to: "2026-12-24",
      before: { from: "2026-11-01", fullTo: "2026-11-23", partial: "2026-11-24" },
    });
    expect(periodOf("month", "2027-01-01").before).toEqual({
      from: "2026-12-01",
      fullTo: "2026-11-30",
      partial: "2026-12-01",
    });
    // The 31st of March: February is there whole, and no day matches today.
    expect(periodOf("month", "2027-03-31").before).toEqual({ from: "2027-02-01", fullTo: "2027-02-28", partial: null });
  });

  it("counts a day back only up to this moment", () => {
    const hours = [
      { starts_at: "2026-11-24T22:00:00Z", net_cents: 400 },
      { starts_at: "2026-11-25T01:00:00Z", net_cents: 900 },
    ];
    expect(soFarBefore(hours, NOW, 30)).toBe(400);
  });
});

describe("where a shop stands", () => {
  const week = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens_at: "11:00", closes_at: "21:00" }));
  const base = {
    open_now: true,
    paused: false,
    paused_until: null,
    online_ordering_enabled: true,
    hours: week,
    special_days: [],
    timezone: TZ,
  };

  it("names the closing time while open", () => {
    expect(outletLine("kitchen", base, NOW)).toEqual({
      division: "kitchen",
      state: "open",
      words: "Open until 9:00 PM",
      detail: null,
    });
  });

  it("says when online orders are paused, or the till alone sells", () => {
    expect(outletLine("kitchen", { ...base, paused: true }, NOW)).toMatchObject({
      state: "paused",
      detail: "Online orders paused",
    });
    expect(outletLine("store", { ...base, online_ordering_enabled: false }, NOW)).toMatchObject({
      state: "till",
      detail: "Till only",
    });
  });

  it("names the next opening when closed: later today, tomorrow, or a weekday", () => {
    const morning = new Date("2026-12-24T14:00:00Z"); // 8 AM Thursday
    expect(outletLine("kitchen", { ...base, open_now: false }, morning).words).toBe("Opens at 11:00 AM");
    const night = new Date("2026-12-25T04:00:00Z"); // 10 PM Thursday
    expect(outletLine("kitchen", { ...base, open_now: false }, night).words).toBe("Opens tomorrow 11:00 AM");
    const friday = new Date("2026-12-26T04:00:00Z"); // 10 PM Friday: closed all weekend
    expect(outletLine("kitchen", { ...base, open_now: false }, friday).words).toBe("Opens Monday 11:00 AM");
  });

  it("follows a special day before the week", () => {
    const special = [{ date: "2026-12-25", is_closed: true, note: null, hours: [] }];
    const night = new Date("2026-12-25T04:00:00Z"); // Thursday night; Friday is Christmas, closed
    expect(outletLine("kitchen", { ...base, open_now: false, special_days: special }, night).words).toBe(
      "Opens Monday 11:00 AM",
    );
    expect(outletLine("kitchen", { ...base, open_now: false, hours: [] }, NOW).words).toBe("Closed");
  });
});

describe("orders, counted as the Orders page counts them", () => {
  const dayStart = new Date("2026-12-24T06:00:00Z");

  it("counts orders placed today once each, and parts by their state", () => {
    const rows = [
      row({ id: "g1", order_id: "a1", status: "pending" }),
      row({ id: "g2", order_id: "a1", status: "accepted", division_code: "store", label: "1001-S" }),
      row({ id: "g3", order_id: "a2", status: "ready", channel: "pos" }),
      row({ id: "g4", order_id: "a3", status: "ready", unknown_at: "2026-12-24T20:00:00Z" }),
      row({ id: "g5", order_id: "a4", status: "cancelled" }),
      // Placed yesterday and still open: not today's, but still in progress.
      row({ id: "g6", order_id: "a5", status: "preparing", placed_at: "2026-12-23T20:00:00Z" }),
    ];
    expect(orderFigures(rows, dayStart, NOW)).toEqual({
      today: 3,
      online: 2,
      counter: 1,
      fresh: 1,
      inProgress: 2,
      ready: 2,
      unknown: 1,
      // Each open part was due 20 minutes after it was placed, before 5:30 PM.
      late: 3,
    });
  });

  it("is due at its pickup time, or its prep time from when the kitchen took it", () => {
    expect(dueAt(row({ scheduled_for: "2026-12-25T18:00:00Z" }))).toBe(Date.parse("2026-12-25T18:00:00Z"));
    expect(dueAt(row({ accepted_at: "2026-12-24T23:10:00Z" }))).toBe(Date.parse("2026-12-24T23:30:00Z"));
    expect(dueAt(row({}))).toBe(Date.parse("2026-12-24T23:20:00Z"));
  });

  it("lists the open parts next due, leaving out finished ones and those nobody marked collected", () => {
    const rows = [
      row({ id: "late", scheduled_for: "2026-12-24T22:00:00Z" }),
      row({ id: "soon", scheduled_for: "2026-12-24T23:45:00Z" }),
      row({ id: "done", status: "completed" }),
      row({ id: "unknown", status: "ready", unknown_at: "2026-12-24T20:00:00Z" }),
      row({ id: "tomorrow", status: "held", scheduled_for: "2026-12-25T17:00:00Z" }),
    ];
    expect(comingUp(rows).map((r) => r.id)).toEqual(["late", "soon", "tomorrow"]);
    expect(comingUp(rows, 1).map((r) => r.id)).toEqual(["late"]);
  });
});

describe("best sellers", () => {
  const item = (over: Partial<ReportItem>): ReportItem => ({
    division: "kitchen",
    product_id: "p1",
    variant_id: "v1",
    name: "Jollof Rice",
    variant_name: "Regular",
    quantity: 1,
    gross_cents: 0,
    discount_cents: 0,
    net_cents: 1000,
    tax_cents: 0,
    ...over,
  });

  it("adds a product's sizes together and ranks by quantity", () => {
    const best = bestSellers([
      item({ variant_id: "v1", quantity: 3, net_cents: 3000 }),
      item({ variant_id: "v2", quantity: 2, net_cents: 3000 }),
      item({ product_id: "p2", name: "Sobolo", quantity: 4, net_cents: 1200 }),
      item({ product_id: "p1", division: "store", name: "Rice bag", quantity: 1 }),
    ]);
    expect(best.map((b) => [b.name, b.quantity, b.net_cents])).toEqual([
      ["Jollof Rice", 5, 6000],
      ["Sobolo", 4, 1200],
      ["Rice bag", 1, 1000],
    ]);
  });
});

describe("needs attention", () => {
  it("names stock as Stock does", () => {
    expect(
      stockCounts([
        { onHand: 0, lowStockAt: 2, mode: "tracked" },
        { onHand: -1, lowStockAt: null, mode: "tracked_allow_negative" },
        { onHand: 2, lowStockAt: 2, mode: "tracked" },
        { onHand: 9, lowStockAt: 2, mode: "tracked" },
      ]),
    ).toEqual({ out: 2, low: 1 });
  });

  it("lists only what has something in it, the most pressing first", () => {
    const items = attentionItems({
      orders: { today: 3, online: 2, counter: 1, fresh: 0, inProgress: 1, ready: 1, unknown: 2, late: 1 },
      payments: { items: 0, stalled: false },
      stock: { out: 0, low: 3 },
      devices: { offline: 1 },
      maintenance: { late: 1, due: 3, repair: 0 },
      refunds: { count: 1, note: "$12.00" },
    });
    expect(items.map((i) => [i.key, i.count, i.href])).toEqual([
      ["late", 1, "/orders?tab=active"],
      ["refunds", 1, "/refunds?state=attention"],
      ["unknown", 2, "/orders?tab=unknown"],
      ["low", 3, "/stock"],
      ["devices", 1, "/devices"],
      ["service-late", 1, "/maintenance"],
      ["service-due", 2, "/maintenance"],
    ]);
    expect(items.find((i) => i.key === "late")?.label).toBe("Order past its time");
  });

  it("is empty when nothing needs anyone, or nothing could be read", () => {
    const none = { orders: null, payments: null, stock: null, devices: null, maintenance: null, refunds: null };
    expect(attentionItems(none)).toEqual([]);
    expect(attentionItems({ ...none, payments: { items: 0, stalled: true } }).map((i) => i.key)).toEqual(["job"]);
  });
});
