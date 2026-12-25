/**
 * Opening hours as the customer sites show them (ADR-107): the week and the special days
 * saved in Admin → Opening hours, for one division or for the market as a whole. Pure, so the
 * browser can keep the "Open now" line current from the same data.
 */

/** Minutes past local midnight; a day may open more than once. */
export interface OpenRange {
  readonly open: number;
  readonly close: number;
}

export interface Schedule {
  readonly timeZone: string;
  /** Seven days, Sunday first. An empty day is closed. */
  readonly week: readonly (readonly OpenRange[])[];
  /** Days that differ from the week, by local date (YYYY-MM-DD). */
  readonly special: Readonly<Record<string, readonly OpenRange[]>>;
}

export interface LocalNow {
  /** YYYY-MM-DD */
  readonly date: string;
  readonly minutes: number;
}

export type OpenState = "open" | "soon" | "closed";

export interface OpenStatus {
  readonly state: OpenState;
  readonly text: string;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** 540 → "9:00 AM". */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "09:30:00" → 570. */
export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

/** The local date and time of a moment in the shop's time zone. */
export function localNow(at: Date, timeZone: string): LocalNow {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** In order, with ranges that touch or overlap joined into one. */
export function joined(ranges: readonly OpenRange[]): OpenRange[] {
  const out: OpenRange[] = [];
  for (const r of [...ranges].sort((a, b) => a.open - b.open)) {
    const last = out.at(-1);
    if (last && r.open <= last.close) out[out.length - 1] = { open: last.open, close: Math.max(last.close, r.close) };
    else out.push(r);
  }
  return out;
}

function hoursOn(schedule: Schedule, date: string): readonly OpenRange[] {
  return schedule.special[date] ?? schedule.week[utc(date).getUTCDay()] ?? [];
}

/** Open whenever any of them is open: the market, when the Kitchen or the Store is. */
export function together(schedules: readonly Schedule[]): Schedule {
  const [first] = schedules;
  if (!first || schedules.length === 1) return first ?? { timeZone: "America/Chicago", week: [], special: {} };
  const dates = new Set(schedules.flatMap((s) => Object.keys(s.special)));
  return {
    timeZone: first.timeZone,
    week: DAYS.map((_, day) => joined(schedules.flatMap((s) => s.week[day] ?? []))),
    special: Object.fromEntries([...dates].map((d) => [d, joined(schedules.flatMap((s) => hoursOn(s, d)))])),
  };
}

/** "Closing soon" applies in the last 60 minutes (UI_UX §2.2). */
export function openStatus(schedule: Schedule, now: LocalNow): OpenStatus {
  const today = hoursOn(schedule, now.date);
  const current = today.find((r) => now.minutes >= r.open && now.minutes < r.close);
  if (current) {
    return current.close - now.minutes <= 60
      ? { state: "soon", text: `Closing soon · until ${clock(current.close)}` }
      : { state: "open", text: `Open now · until ${clock(current.close)}` };
  }
  const later = today.find((r) => r.open > now.minutes);
  if (later) return { state: "closed", text: `Closed · opens today at ${clock(later.open)}` };
  for (let i = 1; i <= 14; i++) {
    const date = addDays(now.date, i);
    const [next] = hoursOn(schedule, date);
    if (!next) continue;
    const day =
      i === 1
        ? "tomorrow"
        : i < 7
          ? DAYS[utc(date).getUTCDay()]!
          : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(utc(date));
    return { state: "closed", text: `Closed · opens ${day} at ${clock(next.open)}` };
  }
  return { state: "closed", text: "Closed" };
}

export interface HoursRow {
  readonly days: string;
  readonly hours: string;
}

/** The week from Monday, with neighbouring days that match on one line: "Monday to Saturday". */
export function weekRows(schedule: Schedule, dash = " – "): HoursRow[] {
  const label = (day: number) =>
    (schedule.week[day] ?? []).map((r) => `${clock(r.open)}${dash}${clock(r.close)}`).join(", ") || "Closed";
  const groups: { from: number; to: number; count: number; hours: string }[] = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const last = groups.at(-1);
    const hours = label(day);
    if (last?.hours === hours) {
      last.to = day;
      last.count++;
    } else groups.push({ from: day, to: day, count: 1, hours });
  }
  return groups.map(({ from, to, count, hours }) => ({
    days:
      count === 7 ? "Every day" : count === 1 ? DAYS[from]! : `${DAYS[from]} ${count === 2 ? "and" : "to"} ${DAYS[to]}`,
    hours,
  }));
}
