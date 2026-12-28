import { describe, expect, it } from "vitest";
import { amount, dueAt, dueText, lasted, lineText, toMake } from "./ticket";
import type { KdsItem, KdsTicket } from "./types";

const item = (
  name: string,
  quantity: number,
  variant: string | null = null,
  picked = false,
  pieces: number | null = null,
) => ({ id: `${name}-${variant}-${quantity}`, name, quantity, variant, picked, pieces }) as KdsItem;
const ticket = (status: KdsTicket["status"], items: KdsItem[]) => ({ status, items }) as unknown as KdsTicket;

describe("how long an order has waited", () => {
  it.each([
    [-5, "0 min"],
    [59 * 60 + 59, "59 min"],
    [60 * 60, "1 h"],
    [125 * 60, "2 h 5 min"],
    [24 * 60 * 60 - 1, "23 h 59 min"],
    [24 * 60 * 60, "1 day"],
    [3017 * 60, "2 days"],
  ])("%i seconds is %s", (seconds, text) => {
    expect(lasted(seconds)).toBe(text);
  });
});

describe("due time", () => {
  const base = {
    scheduled_for: null,
    released_at: "2026-12-23T17:00:00Z",
    release_at: null,
    placed_at: "2026-12-23T16:00:00Z",
    prep_minutes: 25,
  };

  it("is the time the customer chose", () => {
    expect(dueAt({ ...base, scheduled_for: "2026-12-23T18:30:00Z" })).toBe("2026-12-23T18:30:00Z");
  });

  it("for ASAP, is when it reached the kitchen plus the preparation time", () => {
    expect(dueAt(base)).toBe("2026-12-23T17:25:00.000Z");
    expect(dueAt({ ...base, released_at: null })).toBe("2026-12-23T16:25:00.000Z");
    expect(dueAt({ ...base, prep_minutes: null })).toBe("2026-12-23T17:00:00.000Z");
  });

  it("reads in the outlet's time zone, with the day only when it is not today", () => {
    const now = Date.parse("2026-12-24T04:00:00Z"); // 11 PM on the 23rd in New York
    expect(dueText("2026-12-24T04:30:00Z", now, "America/New_York")).toEqual({ time: "11:30", half: "PM", day: null });
    expect(dueText("2026-12-24T17:05:00Z", now, "America/New_York")).toEqual({ time: "12:05", half: "PM", day: "Thu" });
  });
});

describe("amount", () => {
  it("puts the number with the size", () => {
    expect(amount(item("Rice", 1, "Large"))).toBe("1 Large");
    expect(amount(item("Rice", 3))).toBe("3");
    expect(amount(item("Rice", 1.5))).toBe("1.5");
  });

  it("keeps a size that is a number apart from the quantity", () => {
    expect(amount(item("Sobolo", 2, "500 ml"))).toBe("2 × 500 ml");
  });

  it("says the pieces when the size is counted in pieces (ADR-146)", () => {
    expect(amount(item("Tilapia", 2, "Plate", false, 2))).toBe("2 Plates = 4 pcs");
    expect(lineText(item("Tilapia", 1, "Regular", false, 2))).toBe("Tilapia, 1 order (2 pcs)");
  });

  it("makes one line for the list", () => {
    expect(lineText(item("Jollof Rice", 2, "Large"))).toBe("Jollof Rice, 2 Large");
  });
});

describe("to make", () => {
  it("adds up open orders by item and size, the most first", () => {
    const totals = toMake([
      ticket("pending", [item("Jollof Rice", 2, "Large"), item("Meat Pie", 1)]),
      ticket("accepted", [item("Jollof Rice", 1, "Regular")]),
      ticket("preparing", [item("Jollof Rice", 1, "Large"), item("Meat Pie", 2)]),
    ]);
    expect(totals).toEqual([
      {
        name: "Jollof Rice",
        quantity: 4,
        pieces: null,
        sizes: [
          { size: "Large", quantity: 3, pieces: null },
          { size: "Regular", quantity: 1, pieces: null },
        ],
      },
      { name: "Meat Pie", quantity: 3, pieces: null, sizes: [{ size: null, quantity: 3, pieces: null }] },
    ]);
  });

  it("adds up pieces only when every size of the item is counted (ADR-146)", () => {
    const [fish, wings] = toMake([
      ticket("pending", [item("Fish", 2, "Plate", false, 2), item("Fish", 3, "Single", false, 1)]),
      ticket("pending", [item("Wings", 1, "Plate", false, 6), item("Wings", 2, "Pan")]),
    ]);
    expect(fish).toMatchObject({ quantity: 5, pieces: 7 });
    expect(wings).toMatchObject({ quantity: 3, pieces: null });
    expect(wings!.sizes).toEqual([
      { size: "Pan", quantity: 2, pieces: null },
      { size: "Plate", quantity: 1, pieces: 6 },
    ]);
  });

  it("leaves out scheduled, ready, served and cancelled orders, and ticked lines", () => {
    const line = [item("Waakye", 1)];
    expect(
      toMake([
        ticket("held", line),
        ticket("ready", line),
        ticket("completed", line),
        ticket("cancelled", line),
        ticket("preparing", [item("Rice", 1, null, true)]),
      ]),
    ).toEqual([]);
  });

  it("counts scheduled orders when asked, for a later day", () => {
    const line = [item("Waakye", 2)];
    expect(toMake([ticket("held", line), ticket("cancelled", line)], { scheduled: true })).toEqual([
      { name: "Waakye", quantity: 2, pieces: null, sizes: [{ size: null, quantity: 2, pieces: null }] },
    ]);
  });
});
