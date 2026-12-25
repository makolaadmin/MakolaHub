import { describe, expect, it } from "vitest";
import { displayWords, otherPartLine, pickOrder, pickedCount, withPicks } from "./packing";
import type { KdsBoard, KdsItem, KdsOtherPart } from "./types";

const item = (id: string, category: string | null, sort: number | null, picked = false): KdsItem => ({
  id,
  quantity: 1,
  name: id,
  variant: null,
  notes: null,
  requires_preparation: false,
  modifiers: [],
  picked,
  category,
  category_sort: sort,
});

const part = (over: Partial<KdsOtherPart>): KdsOtherPart => ({
  division: "Makola Kitchen",
  division_code: "kitchen",
  items: 2,
  status: "pending",
  release_at: null,
  ready_at: null,
  ready_by: null,
  ...over,
});

const clock = (iso: string) => iso.slice(11, 16);

describe("displayWords", () => {
  it("a Store screen packs; a Kitchen screen, or one that does not say, cooks", () => {
    expect(displayWords("store").packing).toBe(true);
    expect(displayWords("store").lanes).toEqual({ pending: "New", preparing: "Packing", ready: "Packed" });
    expect(displayWords("kitchen").packing).toBe(false);
    expect(displayWords(undefined).lanes.preparing).toBe("Preparing");
  });
});

describe("pickOrder", () => {
  it("groups lines by the shop's category order, keeping the order placed inside each, with Other last", () => {
    const aisles = pickOrder([
      item("rice", "Grains", 2),
      item("loose", null, null),
      item("milk", "Dairy", 1),
      item("beans", "Grains", 2),
    ]);
    expect(aisles.map((a) => a.category)).toEqual(["Dairy", "Grains", "Other"]);
    expect(aisles[1]!.items.map((i) => i.id)).toEqual(["rice", "beans"]);
  });

  it("sorts categories of the same place by name", () => {
    expect(pickOrder([item("a", "Snacks", 0), item("b", "Drinks", 0)]).map((a) => a.category)).toEqual([
      "Drinks",
      "Snacks",
    ]);
  });

  it("counts ticked lines", () => {
    expect(pickedCount([item("a", null, null, true), item("b", null, null)])).toBe(1);
  });
});

describe("otherPartLine", () => {
  it("says how far the Kitchen part is, never what is in it", () => {
    expect(otherPartLine(part({ status: "pending" }), clock)).toBe("Kitchen part: Not started");
    expect(otherPartLine(part({ status: "preparing", ready_by: "2026-12-23T12:40:00Z" }), clock)).toBe(
      "Kitchen part: Preparing · ready about 12:40",
    );
    expect(otherPartLine(part({ status: "held", release_at: "2026-12-23T12:10:00Z" }), clock)).toBe(
      "Kitchen part: Scheduled · starts 12:10",
    );
    expect(otherPartLine(part({ status: "ready", ready_at: "2026-12-23T12:35:00Z" }), clock)).toBe(
      "Kitchen part: Ready since 12:35",
    );
    expect(otherPartLine(part({ status: "completed" }), clock)).toBe("Kitchen part: Handed over");
  });
});

describe("withPicks", () => {
  const board = (items: KdsItem[]) => ({ groups: [{ id: "g", items }] }) as unknown as KdsBoard;

  it("keeps a tick that an older board has not seen yet", () => {
    const next = withPicks(board([item("a", null, null), item("b", null, null)]), new Map([["a", true]]));
    expect(next.groups[0]!.items.map((i) => i.picked)).toEqual([true, false]);
  });

  it("keeps an untick too, and leaves a board with nothing pending as it is", () => {
    expect(withPicks(board([item("a", null, null, true)]), new Map([["a", false]])).groups[0]!.items[0]!.picked).toBe(
      false,
    );
    const same = board([item("a", null, null)]);
    expect(withPicks(same, new Map())).toBe(same);
  });
});
