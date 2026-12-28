import { describe, expect, it } from "vitest";
import {
  pinRefusal,
  pressNumber,
  toCountItems,
  toCountProgress,
  toReceiving,
  toTabletHome,
  toTabletState,
} from "./tablet";

describe("the stock tablet's shapes", () => {
  it("never passes a username to the browser", () => {
    const state = toTabletState({
      name: "Store room",
      time_zone: "America/New_York",
      person: null,
      people: [{ id: "a", name: "Ama", username: "ama", has_pin: true }],
    });
    expect(state.people).toEqual([{ id: "a", name: "Ama", hasPin: true }]);
    expect(JSON.stringify(state)).not.toContain("username");
  });

  it("gives counters no stock on hand", () => {
    const items = toCountItems({ stock: [{ offering_id: "o", variant_id: "v", name: "Garri", on_hand: 12 }] });
    expect(items[0]).toMatchObject({ name: "Garri", onHand: 0, unit: "each" });
  });

  it("reads the tasks a person has", () => {
    expect(toTabletHome({})).toEqual({ receive: false, counts: [], rooms: null });
    const home = toTabletHome({
      receive: true,
      count: [{ outlet_id: "x", division: "store", open: { items: 3, started_by: "Ama" } }],
      rooms: [{ id: "r", name: "Kitchen", open: { counts: { found: 2, listed: 5 } } }],
    });
    expect(home.counts[0]).toEqual({ outletId: "x", division: "store", open: { counted: 3, startedBy: "Ama" } });
    expect(home.rooms?.[0]?.open).toEqual({ found: 2, listed: 5 });
  });

  it("reads a count and what may be received", () => {
    expect(
      toCountProgress({ id: "c", state: "open", division: "kitchen", lines: [{ variant_id: "v", counted: "1.5" }] }),
    ).toEqual({
      id: "c",
      state: "open",
      division: "kitchen",
      lines: [{ variantId: "v", counted: 1.5, countedBy: null }],
    });
    const receiving = toReceiving({ outlets: [{ outlet_id: "x", division: "store", items: [], orders: [] }] });
    expect(receiving.stock[0]?.levels).toEqual({ outletId: "x", canReceive: true, canAdjust: false, items: [] });
  });
});

describe("a refused PIN", () => {
  it("asks for a new one only where one can be set", () => {
    expect(pinRefusal("wrong")).toEqual({ error: "Wrong PIN", newPin: false });
    expect(pinRefusal("new_pin").newPin).toBe(true);
    expect(pinRefusal("unknown").error).toBe("You can't use this tablet now.");
  });
});

describe("the number pad", () => {
  const type = (keys: string, decimals = false) =>
    [...keys].reduce((value, key) => pressNumber(value, key === "<" ? "back" : key, decimals), "");

  it("types whole numbers, and takes them back", () => {
    expect(type("012")).toBe("12");
    expect(type("12<")).toBe("1");
    expect(type("1.5")).toBe("15");
    expect(type("1234567")).toBe("12345");
  });

  it("types weights to the thousandth", () => {
    expect(type(".5", true)).toBe("0.5");
    expect(type("1.2.3456", true)).toBe("1.234");
  });
});
