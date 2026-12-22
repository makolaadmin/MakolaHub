import { describe, expect, it } from "vitest";
import {
  clockLabel,
  deliveryForm,
  deliveryPayload,
  dateLabel,
  hoursPayload,
  orderingProblem,
  rangesLabel,
  rangesProblem,
  weekRows,
  type OrderingInput,
} from "./outlet-settings";

describe("weekRows / hoursPayload", () => {
  const hours = [
    { weekday: 0, opens_at: "11:00", closes_at: "21:00" },
    { weekday: 1, opens_at: "11:00", closes_at: "14:00" },
    { weekday: 1, opens_at: "17:00", closes_at: "24:00" },
  ];
  it("lists Monday first, Sunday last, closed days empty", () => {
    const rows = weekRows(hours);
    expect(rows.map((r) => r.label)).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(rows[0]!.ranges).toEqual([
      { opens_at: "11:00", closes_at: "14:00" },
      { opens_at: "17:00", closes_at: "00:00" },
    ]);
    expect(rows[1]!.ranges).toEqual([]);
    expect(rows[6]!.ranges).toHaveLength(1);
  });
  it("round-trips to the API's rows", () => {
    expect(hoursPayload(weekRows(hours))).toEqual([
      { weekday: 1, opens_at: "11:00", closes_at: "14:00" },
      { weekday: 1, opens_at: "17:00", closes_at: "00:00" },
      { weekday: 0, opens_at: "11:00", closes_at: "21:00" },
    ]);
  });
});

describe("rangesProblem", () => {
  it("accepts a split shift and a close at midnight", () => {
    expect(
      rangesProblem([
        { opens_at: "17:00", closes_at: "00:00" },
        { opens_at: "11:00", closes_at: "14:00" },
      ]),
    ).toBeNull();
  });
  it("refuses overnight, overlapping, missing and too many", () => {
    expect(rangesProblem([{ opens_at: "18:00", closes_at: "02:00" }])).toMatch(/after opening/);
    expect(
      rangesProblem([
        { opens_at: "09:00", closes_at: "14:00" },
        { opens_at: "13:00", closes_at: "20:00" },
      ]),
    ).toMatch(/overlap/);
    expect(rangesProblem([{ opens_at: "", closes_at: "14:00" }])).toMatch(/both times/);
    expect(rangesProblem(Array.from({ length: 4 }, () => ({ opens_at: "09:00", closes_at: "10:00" })))).toMatch(
      /three/,
    );
  });
});

describe("labels", () => {
  it("reads times and days as people say them", () => {
    expect(clockLabel("13:30")).toBe("1:30 PM");
    expect(clockLabel("00:00")).toBe("12:00 AM");
    expect(clockLabel("00:00", true)).toBe("midnight");
    expect(clockLabel("24:00", true)).toBe("midnight");
    expect(rangesLabel([])).toBe("Closed");
    expect(rangesLabel([{ opens_at: "11:00", closes_at: "24:00" }])).toBe("11:00 AM – midnight");
    expect(dateLabel("2026-12-24")).toBe("Thu, Dec 24");
  });
});

describe("orderingProblem", () => {
  const ok: OrderingInput = {
    onlineOrderingEnabled: true,
    posEnabled: true,
    allowGuestCheckout: true,
    prepMinutesMin: 15,
    prepMinutesMax: 30,
    lastOrderCutoffMinutes: 15,
    customerCancelWindowMinutes: 5,
    collectionDeadlineMinutes: 60,
    requirePaymentBeforeHandover: true,
    allowedPosMethods: ["pickup"],
  };
  it("accepts valid settings and refuses each bad value", () => {
    expect(orderingProblem(ok)).toBeNull();
    expect(orderingProblem({ ...ok, prepMinutesMin: 40 })).toMatch(/shortest first/);
    expect(orderingProblem({ ...ok, prepMinutesMax: 12.5 })).toMatch(/prep estimate/);
    expect(orderingProblem({ ...ok, lastOrderCutoffMinutes: 300 })).toMatch(/Last orders/);
    expect(orderingProblem({ ...ok, customerCancelWindowMinutes: -1 })).toMatch(/cancel/);
    expect(orderingProblem({ ...ok, collectionDeadlineMinutes: 5 })).toMatch(/waits/);
    expect(orderingProblem({ ...ok, allowedPosMethods: [] })).toMatch(/till/);
  });
});

describe("deliveryPayload", () => {
  const form = {
    point: "29.65, -95.55",
    tiers: [
      { miles: "6", fee: "4.99" },
      { miles: "3", fee: "$2.99" },
    ],
    minimum: "15",
    freeFrom: "35",
  };
  it("turns dollars into cents and sorts the distances", () => {
    expect(deliveryPayload(form)).toEqual({
      payload: {
        origin_latitude: 29.65,
        origin_longitude: -95.55,
        tiers: [
          { up_to_miles: 3, fee_cents: 299 },
          { up_to_miles: 6, fee_cents: 499 },
        ],
        minimum_cents: 1500,
        free_from_cents: 3500,
      },
    });
  });
  it("round-trips through the form", () => {
    const saved = {
      origin_latitude: 29.65,
      origin_longitude: -95.55,
      minimum_cents: 1500,
      free_from_cents: null,
      tiers: [{ up_to_miles: 3, fee_cents: 299 }],
    };
    expect(deliveryForm(saved)).toEqual({
      point: "29.65, -95.55",
      tiers: [{ miles: "3", fee: "2.99" }],
      minimum: "15",
      freeFrom: "",
    });
  });
  it("refuses a bad point, fee or duplicate, and distances without a starting point", () => {
    expect(deliveryPayload({ ...form, point: "Houston" })).toHaveProperty("problem");
    expect(deliveryPayload({ ...form, tiers: [{ miles: "3", fee: "2.999" }] })).toHaveProperty("problem");
    expect(
      deliveryPayload({
        ...form,
        tiers: [
          { miles: "3", fee: "1" },
          { miles: "3", fee: "2" },
        ],
      }),
    ).toEqual({
      problem: "Two distances cannot be the same.",
    });
    expect(deliveryPayload({ ...form, point: "" })).toEqual({
      problem: "Set where deliveries start before adding distances.",
    });
    expect(deliveryPayload({ ...form, freeFrom: "" })).toHaveProperty("payload.free_from_cents", null);
  });
});
