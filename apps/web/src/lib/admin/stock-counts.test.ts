import { describe, expect, it } from "vitest";
import { differences, stockCountPath, toStockCount, toStockCounts } from "./stock-counts";

const head = {
  id: "c1",
  state: "waiting",
  division: "store",
  started_at: "2026-12-27T10:00:00Z",
  started_by: "Ama",
  finished_at: "2026-12-27T11:00:00Z",
  finished_by: "Kofi",
  decided_by: null,
  items: 2,
};
const line = (change: number | null) => ({
  variant_id: "v",
  name: "Garri",
  size: null,
  unit: "each",
  counted: "4",
  expected: change === null ? null : 4 - change,
  change,
  counted_by: "Ama",
});

describe("counts from the stock tablet", () => {
  it("keeps the three lists apart, and none when nothing came", () => {
    expect(toStockCounts({ waiting: [head], open: [], ended: [] }).waiting[0]).toMatchObject({
      id: "c1",
      division: "store",
      finishedBy: "Kofi",
      items: 2,
    });
    expect(toStockCounts(null)).toEqual({ waiting: [], open: [], ended: [] });
  });

  it("reads a count's lines, with nothing expected for an item that no longer tracks stock", () => {
    const count = toStockCount({ ...head, can_decide: true, lines: [line(-2), line(null)] });
    expect(count.canDecide).toBe(true);
    expect(count.lines.map((l) => [l.expected, l.counted, l.change])).toEqual([
      [6, 4, -2],
      [null, 4, null],
    ]);
  });

  it("says how many items differ", () => {
    const words = (...changes: (number | null)[]) =>
      differences(toStockCount({ ...head, lines: changes.map(line) }).lines);
    expect(words(0, null)).toBe("All as expected");
    expect(words(0, 1)).toBe("1 item differs");
    expect(words(-1, 1)).toBe("2 items differ");
  });

  it("opens over the Stock list", () => {
    expect(stockCountPath("all")).toBe("/stock?count=all");
  });
});
