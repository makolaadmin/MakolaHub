import { openingHours } from "./content";

export type OpenState = "open" | "soon" | "closed";

export interface OpenStatus {
  readonly state: OpenState;
  readonly text: string;
}

const formatHour = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;

const hoursFor = (day: number) => openingHours[day] ?? ([9, 21] as const);

/**
 * Store status for a weekday (0 = Sunday) and minutes past local midnight.
 * "Closing soon" applies in the last 60 minutes (UI_UX §2.2).
 */
export function computeOpenStatus(day: number, minutes: number): OpenStatus {
  const [open, close] = hoursFor(day);
  if (minutes >= open * 60 && minutes < close * 60) {
    return close * 60 - minutes <= 60
      ? { state: "soon", text: `Closing soon · until ${formatHour(close)}` }
      : { state: "open", text: `Open now · until ${formatHour(close)}` };
  }
  if (minutes < open * 60) return { state: "closed", text: `Closed · opens today at ${formatHour(open)}` };
  return { state: "closed", text: `Closed · opens tomorrow at ${formatHour(hoursFor((day + 1) % 7)[0])}` };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Weekday and minutes past midnight in the given time zone. */
export function zonedDayAndMinutes(date: Date, timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: WEEKDAYS.indexOf(get("weekday")), minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}
