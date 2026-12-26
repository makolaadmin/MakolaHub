import { describe, expect, it } from "vitest";
import { readAllPages } from "./order-pages";

const rows = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: `g${from + i}` }));

describe("readAllPages (audit MAK-005)", () => {
  it("reads past the first page: 316 parts in pages of 200 all come back", async () => {
    const all = rows(0, 316);
    const calls: number[] = [];
    const result = await readAllPages(
      async (offset, limit) => {
        calls.push(offset);
        return all.slice(offset, offset + limit);
      },
      200,
      20,
    );
    expect(result.rows).toHaveLength(316);
    expect(result.complete).toBe(true);
    expect(calls).toEqual([0, 200]);
  });

  it("asks once more when the last page is exactly full", async () => {
    const all = rows(0, 400);
    const result = await readAllPages(async (offset, limit) => all.slice(offset, offset + limit), 200, 20);
    expect(result.rows).toHaveLength(400);
    expect(result.complete).toBe(true);
  });

  it("keeps a row once when a new part pushes it onto the next page", async () => {
    const pages = [rows(0, 3), rows(2, 2)];
    const result = await readAllPages(async (offset) => pages[offset / 3] ?? [], 3, 20);
    expect(result.rows.map((r) => r.id)).toEqual(["g0", "g1", "g2", "g3"]);
    expect(result.complete).toBe(true);
  });

  it("says the list is cut when the page limit is reached", async () => {
    const result = await readAllPages(async (offset, limit) => rows(offset, limit), 10, 3);
    expect(result.rows).toHaveLength(30);
    expect(result.complete).toBe(false);
  });
});
