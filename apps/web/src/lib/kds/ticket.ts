import type { KdsItem, KdsTicket } from "./types";
import { amountWords, piecesOf } from "../catalogue/pieces";

/**
 * What a display's card and its "To make" list say (ADR-102): the pickup time, the
 * amount ("2 Large"), and the open orders added up. Pure, so it is unit tested.
 */

/**
 * When the order is due: the time the customer chose, or for an ASAP order the moment it
 * reached this outlet plus its preparation time.
 */
export function dueAt(
  t: Pick<KdsTicket, "scheduled_for" | "released_at" | "release_at" | "placed_at" | "prep_minutes">,
): string {
  if (t.scheduled_for) return t.scheduled_for;
  const from = Date.parse(t.released_at ?? t.release_at ?? t.placed_at);
  return new Date(from + (t.prep_minutes ?? 0) * 60_000).toISOString();
}

export interface DueText {
  readonly time: string;
  readonly half: string;
  /** "Thu" when the order is not for today, so 1:30 tomorrow is never read as today. */
  readonly day: string | null;
}

/** "12:45", "PM", in the outlet's time zone. */
export function dueText(iso: string, now: number, timeZone: string): DueText {
  const at = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" });
  return {
    time: `${part("hour")}:${part("minute")}`,
    half: part("dayPeriod"),
    day:
      date.format(at) === date.format(new Date(now))
        ? null
        : new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(at),
  };
}

/** How long: "14 min", "2 h 5 min", "3 h", then "1 day", "2 days" (owner, 2026-12-28: never "3017 min"). */
export function lasted(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day" : `${days} days`;
}

/** "2 Large", "2 × 500 ml", "2" when there is no size, "2 Plates = 4 pcs" when it is counted in pieces (ADR-146). */
export const amount = (item: Pick<KdsItem, "variant" | "quantity" | "pieces">) =>
  amountWords(item.quantity, item.variant, piecesOf(item.quantity, item.pieces));

/** The same line in one piece, for the list view. */
export const lineText = (item: Pick<KdsItem, "name" | "variant" | "quantity" | "pieces">) =>
  `${item.name}, ${amount(item)}`;

interface SizeTotal {
  readonly size: string | null;
  readonly quantity: number;
  /** All the pieces of that size; null when one of its lines is not counted in pieces. */
  readonly pieces: number | null;
}

export interface Total {
  readonly name: string;
  readonly quantity: number;
  /** All its pieces, when every size is counted in pieces (ADR-146). */
  readonly pieces: number | null;
  /** Largest first. One entry with a null size when the item has no sizes. */
  readonly sizes: readonly SizeTotal[];
}

/** Pieces add up only while everything is counted in pieces. */
const add = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

/**
 * Everything still to make, added up by item and size: orders waiting or being prepared.
 * Ready and cancelled orders are left out, and so are lines already ticked. Scheduled orders
 * count only with `scheduled` (a later day tab, to plan the prep: ADR-103).
 */
export function toMake(groups: readonly KdsTicket[], { scheduled = false } = {}): Total[] {
  const totals = new Map<string, Map<string | null, SizeTotal>>();
  for (const g of groups) {
    const open = g.status === "pending" || g.status === "accepted" || g.status === "preparing";
    if (!open && !(scheduled && g.status === "held")) continue;
    for (const item of g.items) {
      if (item.picked) continue;
      const sizes = totals.get(item.name) ?? new Map<string | null, SizeTotal>();
      const sum = sizes.get(item.variant);
      sizes.set(item.variant, {
        size: item.variant,
        quantity: (sum?.quantity ?? 0) + Number(item.quantity),
        pieces: add(sum ? sum.pieces : 0, piecesOf(item.quantity, item.pieces)),
      });
      totals.set(item.name, sizes);
    }
  }
  return [...totals.entries()]
    .map(([name, sizes]) => ({
      name,
      quantity: [...sizes.values()].reduce((sum, s) => sum + s.quantity, 0),
      pieces: [...sizes.values()].reduce<number | null>((sum, s) => add(sum, s.pieces), 0),
      sizes: [...sizes.values()].sort((a, b) => b.quantity - a.quantity || (a.size ?? "").localeCompare(b.size ?? "")),
    }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}
