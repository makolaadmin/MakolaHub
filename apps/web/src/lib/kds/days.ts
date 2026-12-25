import { dueAt } from "./ticket";
import type { KdsTicket } from "./types";

/**
 * The display's day tabs (ADR-103): Today, Tomorrow and the two days after, in the
 * outlet's time zone. An order already sent to the kitchen (pending, being made, ready)
 * is on Today, whatever its pickup day, so nothing the kitchen must act on hides on
 * another tab. A scheduled order not yet sent sits on the day it is due (Today if that
 * day has passed). Pure, so it is unit tested.
 */

export const DAY_COUNT = 4;

export interface BoardDay {
  /** "2026-12-24" in the outlet's time zone. */
  readonly key: string;
  /** "Today", "Tomorrow", then "Sat 26". */
  readonly label: string;
  readonly tickets: readonly KdsTicket[];
  /** Orders still to be made or handed over: not cancelled or completed. */
  readonly open: number;
}

const keyFormat = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" });

/** The local date of an instant, "YYYY-MM-DD". */
export function dayKey(at: number | string, timeZone: string): string {
  return keyFormat(timeZone).format(new Date(at));
}

/** The date `days` after a "YYYY-MM-DD" date (calendar arithmetic, no time zone). */
function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

function label(key: string, index: number): string {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  const [y, m, d] = key.split("-").map(Number);
  // Noon UTC names the same calendar date in every zone.
  const at = new Date(Date.UTC(y!, m! - 1, d!, 12));
  return `${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(at)} ${d}`;
}

export function boardDays(groups: readonly KdsTicket[], now: number, timeZone: string): BoardDay[] {
  const today = dayKey(now, timeZone);
  const keys = Array.from({ length: DAY_COUNT }, (_, i) => addDays(today, i));
  const last = keys[keys.length - 1]!;
  const byDay = new Map<string, KdsTicket[]>(keys.map((k) => [k, []]));
  const sorted = [...groups].sort((a, b) => Date.parse(dueAt(a)) - Date.parse(dueAt(b)));
  for (const t of sorted) {
    const due = dayKey(dueAt(t), timeZone);
    // Keys sort as text, so earlier days go to Today and anything past the last tab to the last.
    const key = t.status !== "held" || due < today ? today : due > last ? last : due;
    byDay.get(key)!.push(t);
  }
  return keys.map((key, i) => {
    const tickets = byDay.get(key)!;
    return {
      key,
      label: label(key, i),
      tickets,
      open: tickets.filter((t) => t.status !== "cancelled" && t.status !== "completed").length,
    };
  });
}
