import { describe, expect, it } from "vitest";
import { parsePercent, percentInput, percentLabel } from "./tax";

describe("sales tax in Admin (0060)", () => {
  it("reads a percent as basis points", () => {
    expect(parsePercent("8.25")).toBe(825);
    expect(parsePercent(" 8.25 % ")).toBe(825);
    expect(parsePercent("8")).toBe(800);
    expect(parsePercent("8.")).toBe(800);
    expect(parsePercent("8.5")).toBe(850);
    expect(parsePercent(".5")).toBe(50);
    expect(parsePercent("0")).toBe(0);
    expect(parsePercent("100")).toBe(10000);
    // No floating point: 8.29 × 100 is 828.9999… in binary.
    expect(parsePercent("8.29")).toBe(829);
    expect(parsePercent("1.15")).toBe(115);
  });

  it("refuses anything that is not a percent from 0 to 100 with two decimals", () => {
    for (const bad of ["", " ", "%", ".", "abc", "-1", "8.255", "100.01", "101", "1000", "8,25", "1e2", "8.2.5"]) {
      expect(parsePercent(bad), bad).toBeNull();
    }
  });

  it("shows basis points as a percent", () => {
    expect(percentLabel(825)).toBe("8.25%");
    expect(percentLabel(800)).toBe("8%");
    expect(percentLabel(50)).toBe("0.5%");
    expect(percentLabel(0)).toBe("0%");
    expect(percentLabel(10000)).toBe("100%");
    expect(percentInput(829)).toBe("8.29");
  });

  it("round-trips every rate", () => {
    for (let bps = 0; bps <= 10000; bps++) expect(parsePercent(percentInput(bps))).toBe(bps);
  });
});
