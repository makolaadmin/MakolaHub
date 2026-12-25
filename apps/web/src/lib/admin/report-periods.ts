import { addDays, daysBetween, rangeLabel, type ReportDay, type ReportHour } from "./reports";

/**
 * The periods the Reports chart opens (ADR-120): a month into its days, a day into its hours.
 * One period is on the page at a time, and everything on the page is about it. `open` in the
 * address names it: "2026-12" or "2026-12-15", always inside the chosen dates, so a month at
 * the edge of the range holds only the days that were chosen and its days add up to its bar.
 */
export type PeriodUnit = "month" | "day" | "hour";

export interface Period {
  /** What `open` says, or null for the chosen dates themselves. */
  open: string | null;
  from: string;
  to: string;
  /** What each bar of it is. */
  unit: PeriodUnit;
}

export interface Bar {
  /** What opening the bar puts in `open`; an hour's start for an hour, which does not open. */
  key: string;
  /** Under the axis: "Dec", "Dec 15", "2 PM". */
  label: string;
  /** In the tip: "Dec 2026", "Tue, Dec 15", "2 PM – 3 PM". */
  title: string;
  net_cents: number;
  orders: number;
}

/** Up to about two months the bars are days; beyond that they would be hairs, so months. */
export const MAX_DAY_BARS = 62;

interface Dates {
  from: string;
  to: string;
}

const utcFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
const MONTH = utcFormat({ month: "short" });
const MONTH_YEAR = utcFormat({ month: "short", year: "numeric" });
const MONTH_LONG = utcFormat({ month: "long", year: "numeric" });
const DAY = utcFormat({ month: "short", day: "numeric" });
const DAY_LONG = utcFormat({ weekday: "short", month: "short", day: "numeric" });
const DAY_FULL = utcFormat({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

function unitOf({ from, to }: Dates): PeriodUnit {
  if (from === to) return "hour";
  return daysBetween(from, to) + 1 > MAX_DAY_BARS ? "month" : "day";
}

const lastOfMonth = (month: string) => {
  const d = dateOf(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
};

/** The period `open` asks for within the chosen dates; anything else is the chosen dates. */
export function periodOf(open: unknown, range: Dates): Period {
  const root: Period = { open: null, from: range.from, to: range.to, unit: unitOf(range) };
  if (typeof open !== "string" || root.unit === "hour") return root;
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(open) && root.unit === "month") {
    const first = `${open}-01`;
    const last = lastOfMonth(open);
    const from = first < range.from ? range.from : first;
    const to = last > range.to ? range.to : last;
    return from <= to ? { open, from, to, unit: unitOf({ from, to }) } : root;
  }
  if (/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(open) && isDay(open)) {
    if (open >= range.from && open <= range.to) return { open, from: open, to: open, unit: "hour" };
  }
  return root;
}

const isDay = (day: string) => Number(day.slice(8)) >= 1 && day <= lastOfMonth(day.slice(0, 7));

/** One step back out: a day's month when the chosen dates show months, else the chosen dates. */
export function parentOf(period: Period, range: Dates): Period | null {
  if (period.open === null) return null;
  const root = periodOf(null, range);
  if (period.open.length === 7 || root.unit !== "month") return root;
  const month = periodOf(period.open.slice(0, 7), range);
  // A month with only this day in the chosen dates shows the same hours: one step less.
  return month.unit === "hour" ? root : month;
}

/** "December 2026" for a whole month, "Tue, Dec 15, 2026" for a day, else its dates. */
export function periodLabel({ from, to }: Dates): string {
  if (from === to) return DAY_FULL.format(dateOf(from));
  const month = from.slice(0, 7);
  if (from === `${month}-01` && to === lastOfMonth(month)) return MONTH_LONG.format(dateOf(from));
  return rangeLabel(from, to);
}

export function dayBars(days: readonly Pick<ReportDay, "date" | "net_cents" | "orders">[]): Bar[] {
  return days.map((d) => ({
    key: d.date,
    label: DAY.format(dateOf(d.date)),
    title: DAY_LONG.format(dateOf(d.date)),
    net_cents: d.net_cents,
    orders: d.orders,
  }));
}

/** The bars of a period, empty ones included; months are their days added up. */
export function barsOf(
  period: Period,
  report: { days: readonly ReportDay[]; hours: readonly ReportHour[]; outlet: { timezone: string } },
): Bar[] {
  if (period.unit === "hour") {
    const words = hourWords(report.hours, report.outlet.timezone);
    return report.hours.map((h, i) => ({
      key: h.starts_at,
      label: words[i]!.start,
      title: words[i]!.span,
      net_cents: h.net_cents,
      orders: h.orders,
    }));
  }
  if (period.unit === "day") return dayBars(report.days);
  const months = new Map<string, Bar>();
  for (const d of report.days) {
    const key = d.date.slice(0, 7);
    let bar = months.get(key);
    if (!bar) {
      const first = dateOf(`${key}-01`);
      bar = { key, label: MONTH.format(first), title: MONTH_YEAR.format(first), net_cents: 0, orders: 0 };
      months.set(key, bar);
    }
    bar.net_cents += d.net_cents;
    bar.orders += d.orders;
  }
  return [...months.values()];
}

const clock = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;

/**
 * Each hour in the shop's own time: "2 PM" and "2 PM – 3 PM". When the clocks go back an hour
 * comes twice, and both then say which: "1 AM CDT", "1 AM CST".
 */
export function hourWords(
  hours: readonly { starts_at: string }[],
  timeZone: string,
): { start: string; span: string }[] {
  const format = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hourCycle: "h23",
    timeZoneName: "short",
    timeZone,
  });
  const read = (at: number) => {
    const parts = format.formatToParts(new Date(at));
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return { hour: Number(part("hour")) % 24, zone: part("timeZoneName") };
  };
  const all = hours.map(({ starts_at }) => {
    const at = Date.parse(starts_at);
    return { ...read(at), end: read(at + 3_600_000).hour };
  });
  return all.map(({ hour, zone, end }) => {
    const twice = all.filter((o) => o.hour === hour).length > 1;
    const start = twice ? `${clock(hour)} ${zone}` : clock(hour);
    return { start, span: `${start} – ${clock(end)}` };
  });
}
