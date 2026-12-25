/**
 * Dates and times as Admin's fields hold them: "2026-01-05" and "21:00". The arithmetic runs
 * in UTC, so no browser time zone can shift a day.
 */
export const utc = (key: string): Date => new Date(`${key}T00:00:00Z`);
export const keyOf = (d: Date): string => d.toISOString().slice(0, 10);

export const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"] as const;
export const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, m, 1))),
);

/** Today on this device. */
export function localToday(now = new Date()): string {
  return keyOf(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function shiftMonth(month: string, by: number): string {
  const d = utc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return keyOf(d).slice(0, 7);
}

export function shiftDay(key: string, by: number): string {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + by);
  return keyOf(d);
}

/** The month's days in weeks, Sunday first, with blanks before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const first = utc(`${month}-01`);
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (const d = new Date(first); d.getUTCMonth() === first.getUTCMonth(); d.setUTCDate(d.getUTCDate() + 1)) {
    cells.push(keyOf(d));
  }
  return cells;
}

const SHORT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "Jan 5, 2026", or nothing. */
export const dateText = (key: string): string => (key ? SHORT.format(utc(key)) : "");

/** A real day only: Feb 30 is not one. */
function day(year: number, month: number, date: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || date < 1) return null;
  const d = new Date(Date.UTC(year, month - 1, date));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === date ? keyOf(d) : null;
}

/** A typed date: "1/5/2026", "1/5/26", "Jan 5, 2026", "January 5" (this year) or "2026-01-05". */
export function parseDate(text: string, today = localToday()): string | null {
  const t = text.trim().toLowerCase();
  const thisYear = Number(today.slice(0, 4));
  const year = (y: string | undefined) => {
    if (!y) return thisYear;
    if (y.length > 2) return Number(y);
    // "26" is 2026 and "90" is 1990: at most ten years ahead.
    const full = 2000 + Number(y);
    return full > thisYear + 10 ? full - 100 : full;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return day(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/.exec(t);
  if (m) return day(year(m[3]), Number(m[1]), Number(m[2]));
  m = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}|\d{2}))?$/.exec(t);
  if (m) {
    const month = MONTHS.findIndex((name) => name.toLowerCase().startsWith(m![1]!));
    return month < 0 ? null : day(year(m[3]), month + 1, Number(m[2]));
  }
  return null;
}

/** "9:00 PM" for "21:00", or nothing. */
export function timeText(time: string): string {
  const [h, m] = time.split(":").map(Number);
  if (!time || h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) return "";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h % 24 < 12 ? "AM" : "PM"}`;
}

/** A typed time: "9", "9pm", "9:30 pm", "930pm" or "21:00". */
export function parseTime(text: string): string | null {
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(?:([ap])\.?m?\.?)?$/.exec(text.trim().toLowerCase());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (minute > 59) return null;
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3] === "p" ? 12 : 0);
  } else if (hour > 23) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** What the list of times offers: every quarter of an hour, from midnight. */
export const DAY_TIMES: readonly string[] = Array.from(
  { length: 96 },
  (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`,
);
