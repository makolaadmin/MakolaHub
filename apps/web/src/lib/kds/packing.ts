import type { KdsBoard, KdsItem, KdsOtherPart, KdsStatus } from "./types";

/**
 * The words and pick order of a display (ADR-095). A screen at the Store outlet is a
 * packing display: New · Packing · Packed, a tick per line, lines in the shop's category
 * order. A Kitchen screen keeps its own words. Pure, so it is unit tested.
 */

export interface DisplayWords {
  readonly packing: boolean;
  readonly fallbackTitle: string;
  readonly lanes: { readonly pending: string; readonly preparing: string; readonly ready: string };
  readonly status: Record<KdsStatus, string>;
  readonly complete: string;
  readonly history: string;
  readonly historyEmpty: string;
  readonly doNot: string;
  readonly elapsed: string;
  /** The list of open items added up. */
  readonly totals: string;
  readonly totalsEmpty: string;
}

const KITCHEN: DisplayWords = {
  packing: false,
  fallbackTitle: "Kitchen display",
  lanes: { pending: "Pending", preparing: "Preparing", ready: "Ready" },
  status: {
    held: "Scheduled",
    pending: "New",
    accepted: "Accepted",
    preparing: "Preparing",
    ready: "Ready",
    completed: "Served",
    cancelled: "Cancelled",
  },
  complete: "Served",
  history: "Served history",
  historyEmpty: "Nothing served in the last 30 minutes.",
  doNot: "Do not make.",
  elapsed: "Time since the order was sent to the kitchen",
  totals: "To make",
  totalsEmpty: "Nothing to make.",
};

const STORE: DisplayWords = {
  packing: true,
  fallbackTitle: "Store display",
  lanes: { pending: "New", preparing: "Packing", ready: "Packed" },
  status: {
    held: "Scheduled",
    pending: "New",
    accepted: "Accepted",
    preparing: "Packing",
    ready: "Packed",
    completed: "Collected",
    cancelled: "Cancelled",
  },
  complete: "Hand over",
  history: "Collected history",
  historyEmpty: "Nothing collected in the last 30 minutes.",
  doNot: "Do not pack.",
  elapsed: "Time since the order reached the Store",
  totals: "To pack",
  totalsEmpty: "Nothing to pack.",
};

export function displayWords(divisionCode: string | undefined): DisplayWords {
  return divisionCode === "store" ? STORE : KITCHEN;
}

export interface Aisle {
  readonly category: string;
  readonly items: readonly KdsItem[];
}

/** Lines grouped by the shop's category order (uncategorised last, as "Other"), each group in the order placed. */
export function pickOrder(items: readonly KdsItem[]): Aisle[] {
  const aisles = new Map<string, { sort: number; items: KdsItem[] }>();
  for (const item of items) {
    const name = item.category ?? "Other";
    const sort = item.category === null ? Number.MAX_SAFE_INTEGER : (item.category_sort ?? Number.MAX_SAFE_INTEGER - 1);
    const aisle = aisles.get(name) ?? { sort, items: [] };
    aisle.sort = Math.min(aisle.sort, sort);
    aisle.items.push(item);
    aisles.set(name, aisle);
  }
  return [...aisles.entries()]
    .sort(([a, x], [b, y]) => x.sort - y.sort || (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b)))
    .map(([category, aisle]) => ({ category, items: aisle.items }));
}

export function pickedCount(items: readonly KdsItem[]): number {
  return items.filter((i) => i.picked).length;
}

const PART: Record<string, string> = { kitchen: "Kitchen", store: "Store" };

/** "Store part: 2 items": the kitchen only needs to know there is more to this order. */
export function otherPartCount(part: KdsOtherPart): string {
  return `${PART[part.division_code] ?? part.division} part: ${part.items} item${part.items === 1 ? "" : "s"}`;
}

/** "Kitchen part: Preparing · ready about 12:40": how far the other part of a mixed order is. */
export function otherPartLine(part: KdsOtherPart, clock: (iso: string) => string): string {
  const name = `${PART[part.division_code] ?? part.division} part`;
  switch (part.status) {
    case "held":
      return `${name}: Scheduled${part.release_at ? ` · starts ${clock(part.release_at)}` : ""}`;
    case "pending":
      return `${name}: Not started`;
    case "accepted":
    case "preparing":
      return `${name}: ${part.status === "accepted" ? "Accepted" : "Preparing"}${
        part.ready_by ? ` · ready about ${clock(part.ready_by)}` : ""
      }`;
    case "ready":
      return `${name}: Ready${part.ready_at ? ` since ${clock(part.ready_at)}` : ""}`;
    case "out_for_delivery":
      return `${name}: Out for delivery`;
    case "completed":
      return `${name}: Handed over`;
    default:
      return `${name}: Cancelled`;
  }
}

/**
 * A board with ticks laid over it: the ones still being saved. A board fetched before a
 * tick was saved would otherwise untick it, and "Packed" would then ask about a line
 * the packer has ticked.
 */
export function withPicks(board: KdsBoard, picks: ReadonlyMap<string, boolean>): KdsBoard {
  if (picks.size === 0) return board;
  return {
    ...board,
    groups: board.groups.map((g) =>
      g.items.some((i) => picks.has(i.id))
        ? { ...g, items: g.items.map((i) => (picks.has(i.id) ? { ...i, picked: picks.get(i.id)! } : i)) }
        : g,
    ),
  };
}
