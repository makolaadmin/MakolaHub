import { describe, expect, it } from "vitest";
import {
  addDays,
  centsToDecimal,
  csvCell,
  csvFileName,
  daysBetween,
  formatDuration,
  rangeLabel,
  reportsPath,
  resolveRange,
  toCsv,
} from "./reports";

const TODAY = "2026-03-15";

describe("report ranges", () => {
  it("does calendar arithmetic without time zones, across month and leap days", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
  });

  it("resolves the presets against the outlet's today", () => {
    expect(resolveRange({}, TODAY)).toMatchObject({ key: "7d", from: "2026-03-09", to: TODAY });
    expect(resolveRange({ range: "today" }, TODAY)).toMatchObject({ from: TODAY, to: TODAY });
    expect(resolveRange({ range: "yesterday" }, TODAY)).toMatchObject({ from: "2026-03-14", to: "2026-03-14" });
    expect(resolveRange({ range: "30d" }, TODAY)).toMatchObject({ from: "2026-02-14", to: TODAY });
    expect(resolveRange({ range: "month" }, TODAY)).toMatchObject({ from: "2026-03-01", to: TODAY });
    expect(resolveRange({ range: "last-month" }, TODAY)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolveRange({ range: "last-month" }, "2026-01-10")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolveRange({ range: "nonsense" }, TODAY)).toMatchObject({ key: "7d", problem: null });
  });

  it("accepts a valid custom range and refuses a bad one with a reason", () => {
    expect(resolveRange({ range: "custom", from: "2026-03-01", to: "2026-03-05" }, TODAY)).toEqual({
      key: "custom",
      from: "2026-03-01",
      to: "2026-03-05",
      problem: null,
    });
    expect(resolveRange({ from: "2026-03-01", to: "2026-03-05" }, TODAY).key).toBe("custom");
    expect(resolveRange({ range: "custom", from: "2026-03-05", to: "2026-03-01" }, TODAY).problem).toMatch(/before/);
    expect(resolveRange({ range: "custom", from: "2026-03-05", to: "2026-03-16" }, TODAY).problem).toMatch(
      /after today/,
    );
    expect(resolveRange({ range: "custom", from: "2025-03-13", to: TODAY }, TODAY).problem).toMatch(/a year/);
    expect(resolveRange({ range: "custom", from: "2025-03-14", to: TODAY }, TODAY).problem).toBeNull();
    expect(resolveRange({ range: "custom", from: "2026-02-31", to: TODAY }, TODAY).problem).not.toBeNull();
    expect(resolveRange({ range: "custom", from: "x", to: TODAY }, TODAY)).toMatchObject({ key: "7d" });
    expect(resolveRange({ range: "custom", from: ["2026-03-01"], to: TODAY }, TODAY).problem).not.toBeNull();
  });

  it("labels ranges", () => {
    expect(rangeLabel("2026-03-07", "2026-03-07")).toBe("Mar 7, 2026");
    expect(rangeLabel("2026-03-07", "2026-03-13")).toBe("Mar 7 – Mar 13, 2026");
    expect(rangeLabel("2025-12-30", "2026-01-02")).toBe("Dec 30, 2025 – Jan 2, 2026");
  });
});

describe("report formatting", () => {
  it("formats durations", () => {
    expect(formatDuration(null)).toBe("–");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(725)).toBe("12m 05s");
    expect(formatDuration(3720)).toBe("1h 02m");
  });

  it("writes cents as plain decimals", () => {
    expect(centsToDecimal(0)).toBe("0.00");
    expect(centsToDecimal(5)).toBe("0.05");
    expect(centsToDecimal(123456)).toBe("1234.56");
    expect(centsToDecimal(-5)).toBe("-0.05");
  });
});

describe("CSV export", () => {
  it("neutralises text a spreadsheet would run as a formula", () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("Jollof Rice")).toBe("Jollof Rice");
  });

  it("keeps the division and the range in the address", () => {
    expect(reportsPath("all")).toBe("/reports");
    expect(reportsPath("store", { range: "30d" })).toBe("/reports?show=store&range=30d");
    expect(reportsPath("kitchen", { range: "custom", from: "2026-03-07", to: "2026-03-08" })).toBe(
      "/reports?show=kitchen&range=custom&from=2026-03-07&to=2026-03-08",
    );
    expect(reportsPath("all", { range: undefined })).toBe("/reports");
  });

  it("quotes commas, quotes and line breaks; numbers stay numbers", () => {
    expect(csvCell('Stew, "large"')).toBe('"Stew, ""large"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
    expect(
      toCsv([
        ["Item", "Net"],
        ["Rice", "15.00"],
      ]),
    ).toBe("Item,Net\r\nRice,15.00\r\n");
  });

  it("names the file safely", () => {
    expect(csvFileName("kitchen", "By item", "2026-03-07", "2026-03-13")).toBe(
      "makola-kitchen-by-item-2026-03-07-to-2026-03-13.csv",
    );
  });
});
