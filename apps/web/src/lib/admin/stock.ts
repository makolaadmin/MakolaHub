import type { DivisionCode } from "@makola/config";
import type { Show } from "./division";

/**
 * Stock (M3.7, FR-M-15, ADR-080): the shapes api.stock_levels and api.stock_activity
 * return, and the words the pages use for them. The database keeps every quantity; these
 * only describe them.
 */

export type StockMode = "tracked" | "tracked_allow_negative";

export interface StockItem {
  readonly offeringId: string;
  readonly variantId: string;
  readonly name: string;
  readonly size: string | null;
  readonly mode: StockMode;
  /** What it is counted in: "each", or "lb" for an item sold by weight. */
  readonly unit: string;
  readonly onHand: number;
  readonly lowStockAt: number | null;
  readonly updatedAt: string | null;
}

export interface StockLevels {
  readonly outletId: string;
  readonly canReceive: boolean;
  readonly canAdjust: boolean;
  readonly items: readonly StockItem[];
}

export type StockState = "in_stock" | "low" | "none_left" | "out" | "below_zero";

export const STOCK_STATE_LABEL: Record<StockState, string> = {
  in_stock: "In stock",
  low: "Low",
  none_left: "None left",
  out: "Sold out",
  below_zero: "Below zero",
};

export const STOCK_STATE_TONE: Record<StockState, "good" | "warn" | "bad"> = {
  in_stock: "good",
  low: "warn",
  none_left: "warn",
  out: "bad",
  below_zero: "bad",
};

/**
 * Where an item stands: below zero (only a keep-selling item gets there); at zero, sold out
 * (it stops selling) or none left (it keeps selling); at or under its low-stock line; or in
 * stock.
 */
export function stockState(item: Pick<StockItem, "onHand" | "lowStockAt" | "mode">): StockState {
  if (item.onHand < 0) return "below_zero";
  if (item.onHand === 0) return item.mode === "tracked" ? "out" : "none_left";
  if (item.lowStockAt !== null && item.onHand <= item.lowStockAt) return "low";
  return "in_stock";
}

/** "12", "1.5 lb", "−3": quantities as people write them (no trailing zeros). */
export function formatQuantity(value: number, unit = "each"): string {
  const text =
    new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(Math.abs(value)) +
    (unit === "each" ? "" : ` ${unit}`);
  return value < 0 ? `−${text}` : text;
}

/** A change with its sign: "+12", "−2". */
export function formatChange(value: number, unit = "each"): string {
  return value > 0 ? `+${formatQuantity(value, unit)}` : formatQuantity(value, unit);
}

export type MovementReason =
  "receipt" | "sale" | "return" | "adjustment" | "waste" | "count" | "transfer_in" | "transfer_out";

export const REASON_LABEL: Record<MovementReason, string> = {
  receipt: "Received",
  sale: "Sold",
  return: "Returned (cancelled order)",
  adjustment: "Correction",
  waste: "Waste",
  count: "Count",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

export interface StockMovement {
  readonly id: string;
  readonly at: string;
  readonly variantId: string;
  readonly name: string;
  readonly size: string | null;
  readonly quantity: number;
  readonly unit: string;
  readonly reason: MovementReason;
  readonly note: string | null;
  readonly unitCostCents: number | null;
  readonly who: string;
  readonly orderNumber: string | null;
}

export type ActivityKind = "receipt" | "adjustment" | "count" | "sale";

export interface HistoryTab {
  /** Null: every kind of change. */
  readonly kind: ActivityKind | null;
  /** `?kind=` on Stock history; the address of the kind's own page before ADR-092. */
  readonly slug: string;
  readonly label: string;
  readonly empty: string;
}

/** The tabs of Stock history (ADR-092). */
export const HISTORY_TABS: readonly [HistoryTab, ...HistoryTab[]] = [
  { kind: null, slug: "all", label: "All", empty: "No stock changes yet." },
  { kind: "receipt", slug: "received", label: "Received", empty: "No stock received yet." },
  { kind: "adjustment", slug: "adjustments", label: "Adjustments", empty: "No waste or corrections yet." },
  { kind: "count", slug: "counts", label: "Counts", empty: "No counts yet." },
  { kind: "sale", slug: "sold", label: "Sales", empty: "Nothing tracked has been sold yet." },
];

/** The tab a `?kind=` value names; All for none or an unknown one. */
export function historyTab(slug: unknown): HistoryTab {
  return HISTORY_TABS.find((t) => t.slug === slug) ?? HISTORY_TABS[0];
}

/** Stock levels for a choice of division; both is the plain address (ADR-093). */
export const stockPath = (show: Show): string => (show === "all" ? "/stock" : `/stock?show=${show}`);

/** Stock history for a choice of division and a tab; both divisions and All are left out. */
export function stockHistoryPath(show: Show, slug: string): string {
  const query = new URLSearchParams();
  if (show !== "all") query.set("show", show);
  if (historyTab(slug).kind) query.set("kind", slug);
  return query.size ? `/stock/history?${query}` : "/stock/history";
}

/** One division's outlet whose stock a page lists. */
export interface StockOutlet {
  readonly id: string;
  readonly division: DivisionCode;
}

export type OutletMovement = StockMovement & { readonly division: DivisionCode };

/**
 * The outlets' pages of changes as one list, newest first. Every page starts before the same
 * moment, so the list stops where the first cut-off page does: past it that outlet may have
 * changes not read yet. A cut-off page also gives up its last moment, which may continue on
 * its next page (one order can move several items at once). "Show more" then goes on from
 * the last row listed, and nothing is skipped or listed twice.
 */
export function mergeMovements(
  pages: ReadonlyArray<{ division: DivisionCode; rows: readonly StockMovement[]; more: boolean }>,
): { rows: OutletMovement[]; more: boolean } {
  let until = "";
  const read = pages.map((page) => {
    if (!page.more) return page;
    const last = page.rows.at(-1)?.at;
    const whole = page.rows.filter((m) => m.at !== last);
    // A page that is all one moment is listed as it is.
    const rows = whole.length ? whole : page.rows;
    const end = rows.at(-1)?.at ?? "";
    if (end > until) until = end;
    return { ...page, rows };
  });
  const all = read
    .flatMap((page) => page.rows.map((m) => ({ ...m, division: page.division })))
    // The database's timestamps share one format and time zone, so they compare as text, to the microsecond.
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { rows: all.filter((m) => m.at >= until), more: pages.some((page) => page.more) };
}

type Json = Record<string, unknown>;

export function toStockLevels(raw: Json): StockLevels {
  return {
    outletId: String(raw.outlet_id),
    canReceive: raw.can_receive === true,
    canAdjust: raw.can_adjust === true,
    items: ((raw.items as Json[] | null) ?? []).map((i) => ({
      offeringId: String(i.offering_id),
      variantId: String(i.variant_id),
      name: String(i.name),
      size: (i.size as string | null) ?? null,
      mode: i.mode === "tracked_allow_negative" ? "tracked_allow_negative" : "tracked",
      unit: String(i.unit ?? "each"),
      onHand: Number(i.on_hand ?? 0),
      lowStockAt: i.low_stock_at === null || i.low_stock_at === undefined ? null : Number(i.low_stock_at),
      updatedAt: (i.updated_at as string | null) ?? null,
    })),
  };
}

export function toMovements(raw: Json): { rows: StockMovement[]; more: boolean } {
  return {
    more: raw.more === true,
    rows: ((raw.rows as Json[] | null) ?? []).map((m) => ({
      id: String(m.id),
      at: String(m.at),
      variantId: String(m.variant_id),
      name: String(m.name),
      size: (m.size as string | null) ?? null,
      quantity: Number(m.quantity),
      unit: String(m.unit ?? "each"),
      reason: m.reason as MovementReason,
      note: (m.note as string | null) ?? null,
      unitCostCents: m.unit_cost_cents === null || m.unit_cost_cents === undefined ? null : Number(m.unit_cost_cents),
      who: String(m.who ?? ""),
      orderNumber: (m.order_number as string | null) ?? null,
    })),
  };
}

/** A typed quantity: up to 3 decimals, at most 100,000; null when it is not one. */
export function parseQuantity(value: string): number | null {
  const text = value.trim().replace(/,/g, "");
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(text)) return null;
  const n = Number(text);
  return n <= 100000 ? n : null;
}
