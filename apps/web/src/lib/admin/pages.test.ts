import { describe, expect, it } from "vitest";
import { listPage, pageItems, pageRange, pastEnd } from "./pages";

describe("page numbers", () => {
  it("shows every page when there are few", () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(2, 3)).toEqual([1, 2, 3]);
    expect(pageItems(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("shortens a long list around the current page", () => {
    expect(pageItems(1, 40)).toEqual([1, 2, 3, 4, 5, null, 40]);
    expect(pageItems(20, 40)).toEqual([1, null, 19, 20, 21, null, 40]);
    expect(pageItems(40, 40)).toEqual([1, null, 36, 37, 38, 39, 40]);
  });

  it("always has seven places, the current page among them", () => {
    for (let page = 1; page <= 12; page++) {
      const items = pageItems(page, 12);
      expect(items).toHaveLength(7);
      expect(items).toContain(page);
    }
  });

  it("reads the page from an address safely", () => {
    expect(listPage("3")).toBe(3);
    for (const bad of ["0", "-2", "1.5", "x", "99999", ["2"], undefined]) expect(listPage(bad)).toBe(1);
  });

  it("knows a page past the end", () => {
    expect(pastEnd(3, 50, 149)).toBeNull();
    expect(pastEnd(4, 50, 149)).toBe(3);
    expect(pastEnd(1, 50, 0)).toBeNull();
    expect(pastEnd(2, 50, 0)).toBe(1);
  });

  it("says which rows are shown", () => {
    expect(pageRange(1, 50, 149)).toBe("1–50 of 149");
    expect(pageRange(3, 50, 149)).toBe("101–149 of 149");
    expect(pageRange(21, 50, 1149)).toBe("1,001–1,050 of 1,149");
  });
});
