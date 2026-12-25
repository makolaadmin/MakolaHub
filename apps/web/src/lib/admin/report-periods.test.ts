import { describe, expect, it } from "vitest";
import { barsOf, hourWords, parentOf, periodLabel, periodOf } from "./report-periods";
import { addDays, resolveRange, type ReportDay, type ReportHour } from "./reports";

const TODAY = "2026-12-24";
const YEAR = resolveRange({ range: "12m" }, TODAY);
const THIRTY = resolveRange({ range: "30d" }, TODAY);

const figures = { tax_cents: 0, total_cents: 0, prep_avg_seconds: null };
/** Every day of the range, worth its place in it. */
function daysOf({ from, to }: { from: string; to: string }): ReportDay[] {
  const days: ReportDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    days.push({ date, orders: 1, net_cents: days.length + 1, ...figures });
  }
  return days;
}
const report = (days: ReportDay[], hours: ReportHour[] = []) => ({
  days,
  hours,
  outlet: { timezone: "America/Chicago" },
});
const hoursFrom = (start: string, n: number): ReportHour[] =>
  Array.from({ length: n }, (_, i) => ({
    starts_at: new Date(Date.parse(start) + i * 3_600_000).toISOString(),
    orders: 0,
    net_cents: 0,
    ...figures,
  }));

describe("what a period's bars are", () => {
  it("months for a long range, days up to two months, hours for one day", () => {
    expect(YEAR).toMatchObject({ key: "12m", from: "2026-01-01", to: TODAY });
    expect(periodOf(null, YEAR)).toEqual({ open: null, from: "2026-01-01", to: TODAY, unit: "month" });
    expect(periodOf(null, THIRTY).unit).toBe("day");
    expect(periodOf(null, { from: "2026-03-01", to: "2026-05-01" }).unit).toBe("day");
    expect(periodOf(null, { from: "2026-03-01", to: "2026-05-02" }).unit).toBe("month");
    expect(periodOf(null, { from: TODAY, to: TODAY }).unit).toBe("hour");
  });

  it("reaches twelve months back across the new year, within the database's limit", () => {
    expect(resolveRange({ range: "12m" }, "2028-12-31")).toMatchObject({ from: "2028-01-01", to: "2028-12-31" });
    expect(resolveRange({ range: "12m" }, "2026-03-15")).toMatchObject({ from: "2025-04-01", problem: null });
  });
});

describe("opening a bar", () => {
  it("opens a month into its days and a day into its hours", () => {
    expect(periodOf("2026-02", YEAR)).toEqual({ open: "2026-02", from: "2026-02-01", to: "2026-02-28", unit: "day" });
    expect(periodOf("2026-02-14", YEAR)).toEqual({
      open: "2026-02-14",
      from: "2026-02-14",
      to: "2026-02-14",
      unit: "hour",
    });
  });

  it("keeps a month at the edge to the chosen dates", () => {
    const range = { from: "2026-01-20", to: "2026-04-05" };
    expect(periodOf("2026-01", range)).toMatchObject({ from: "2026-01-20", to: "2026-01-31" });
    expect(periodOf("2026-04", range)).toMatchObject({ from: "2026-04-01", to: "2026-04-05" });
  });

  it("shows the chosen dates for anything outside them or unreadable", () => {
    for (const open of [
      "2025-12",
      "2027-01-01",
      "2026-13",
      "2026-02-30",
      "2026-02-00",
      "x",
      "",
      undefined,
      ["2026-02"],
    ]) {
      expect(periodOf(open, YEAR).open).toBeNull();
    }
    // Days on the chart: a month is not one of its bars. Hours do not open.
    expect(periodOf("2026-12", THIRTY).open).toBeNull();
    expect(periodOf(TODAY, { from: TODAY, to: TODAY }).open).toBeNull();
  });
});

describe("going back", () => {
  const back = (open: string, range: { from: string; to: string }) => parentOf(periodOf(open, range), range)?.open;

  it("takes one step at a time", () => {
    expect(back("2026-02-14", YEAR)).toBe("2026-02");
    expect(back("2026-02", YEAR)).toBeNull();
    expect(back("2026-12-15", THIRTY)).toBeNull();
    expect(parentOf(periodOf(null, YEAR), YEAR)).toBeNull();
  });

  it("skips a month that has only that day in the chosen dates", () => {
    const range = { from: "2026-01-31", to: "2026-04-05" };
    expect(periodOf("2026-01", range).unit).toBe("hour");
    expect(back("2026-01-31", range)).toBeNull();
  });
});

describe("bars", () => {
  it("a month's bar is the sum of the days it opens into", () => {
    for (const range of [YEAR, { from: "2026-01-20", to: "2026-04-05" }]) {
      const days = daysOf(range);
      const months = barsOf(periodOf(null, range), report(days));
      expect(months.reduce((sum, b) => sum + b.net_cents, 0)).toBe(days.reduce((sum, d) => sum + d.net_cents, 0));
      for (const month of months) {
        const inside = periodOf(month.key, range);
        const parts = barsOf(inside, report(days.filter((d) => d.date >= inside.from && d.date <= inside.to)));
        expect(parts.reduce((sum, b) => sum + b.net_cents, 0)).toBe(month.net_cents);
        expect(parts.reduce((sum, b) => sum + b.orders, 0)).toBe(month.orders);
      }
    }
  });

  it("names months, days and hours", () => {
    expect(barsOf(periodOf(null, YEAR), report(daysOf(YEAR)))[11]).toMatchObject({ label: "Dec", title: "Dec 2026" });
    expect(barsOf(periodOf(null, THIRTY), report(daysOf(THIRTY)))[29]).toMatchObject({
      key: TODAY,
      label: "Dec 24",
      title: "Thu, Dec 24",
    });
    const hours = barsOf(periodOf("2026-12-15", THIRTY), report([], hoursFrom("2026-12-15T06:00:00Z", 24)));
    expect(hours).toHaveLength(24);
    expect(hours[0]).toMatchObject({ label: "12 AM", title: "12 AM – 1 AM", net_cents: 0 });
    expect(hours[11]!.title).toBe("11 AM – 12 PM");
    expect(hours[23]!.title).toBe("11 PM – 12 AM");
  });

  it("follows the shop's clock when it changes", () => {
    const spring = hourWords(hoursFrom("2026-03-08T06:00:00Z", 23), "America/Chicago");
    expect(spring.slice(1, 3)).toEqual([
      { start: "1 AM", span: "1 AM – 3 AM" },
      { start: "3 AM", span: "3 AM – 4 AM" },
    ]);
    const autumn = hourWords(hoursFrom("2026-11-01T05:00:00Z", 25), "America/Chicago");
    expect(autumn.slice(1, 4).map((h) => h.start)).toEqual(["1 AM CDT", "1 AM CST", "2 AM"]);
  });
});

describe("the words for a period", () => {
  it("names a whole month, a day, or the dates", () => {
    expect(periodLabel({ from: "2026-02-01", to: "2026-02-28" })).toBe("February 2026");
    expect(periodLabel({ from: "2026-12-01", to: TODAY })).toBe("Dec 1 – Dec 24, 2026");
    expect(periodLabel({ from: TODAY, to: TODAY })).toBe("Thu, Dec 24, 2026");
  });
});
