import type { KdsItem, KdsTicket } from "./types";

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

function count(q: number): string {
  return Number.isInteger(Number(q)) ? String(Number(q)) : Number(q).toFixed(2).replace(/0+$/, "");
}

/** "2 Large", or "2" when there is no size. "2 × 500 ml" when the size starts with a number. */
export function amount(quantity: number, size: string | null): string {
  if (!size) return count(quantity);
  return /^\d/.test(size) ? `${count(quantity)} × ${size}` : `${count(quantity)} ${size}`;
}

/** The same line in one piece, for the list view. */
export const lineText = (item: Pick<KdsItem, "name" | "variant" | "quantity">) =>
  `${item.name}, ${amount(item.quantity, item.variant)}`;

export interface Total {
  readonly name: string;
  readonly quantity: number;
  /** Largest first. One entry with a null size when the item has no sizes. */
  readonly sizes: readonly { readonly size: string | null; readonly quantity: number }[];
}

/**
 * Everything still to make, added up by item and size: orders waiting or being prepared.
 * Ready and cancelled orders are left out, and so are lines already ticked. Scheduled orders
 * count only with `scheduled` (a later day tab, to plan the prep: ADR-103).
 */
export function toMake(groups: readonly KdsTicket[], { scheduled = false } = {}): Total[] {
  const totals = new Map<string, Map<string | null, number>>();
  for (const g of groups) {
    const open = g.status === "pending" || g.status === "accepted" || g.status === "preparing";
    if (!open && !(scheduled && g.status === "held")) continue;
    for (const item of g.items) {
      if (item.picked) continue;
      const sizes = totals.get(item.name) ?? new Map<string | null, number>();
      sizes.set(item.variant, (sizes.get(item.variant) ?? 0) + Number(item.quantity));
      totals.set(item.name, sizes);
    }
  }
  return [...totals.entries()]
    .map(([name, sizes]) => ({
      name,
      quantity: [...sizes.values()].reduce((sum, n) => sum + n, 0),
      sizes: [...sizes.entries()]
        .map(([size, quantity]) => ({ size, quantity }))
        .sort((a, b) => b.quantity - a.quantity || (a.size ?? "").localeCompare(b.size ?? "")),
    }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}
