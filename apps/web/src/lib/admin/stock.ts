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

/** Each kind of change has its own page under /kitchen/stock/<slug> and /store/stock/<slug>. */
export const ACTIVITY_KINDS: ReadonlyArray<{
  key: ActivityKind;
  slug: string;
  label: string;
  title: string;
  empty: string;
}> = [
  { key: "receipt", slug: "received", label: "Received", title: "Receiving", empty: "No stock received yet." },
  {
    key: "adjustment",
    slug: "adjustments",
    label: "Adjustments",
    title: "Adjustments",
    empty: "No waste or corrections yet.",
  },
  { key: "count", slug: "counts", label: "Counts", title: "Stock counts", empty: "No counts yet." },
  { key: "sale", slug: "sold", label: "Sales", title: "Stock sold", empty: "Nothing tracked has been sold yet." },
];

export function activityKind(value: unknown): ActivityKind {
  return ACTIVITY_KINDS.find((k) => k.key === value)?.key ?? "receipt";
}

/** The kind a page slug names, or null for an unknown page. */
export function kindOfSlug(slug: string): ActivityKind | null {
  return ACTIVITY_KINDS.find((k) => k.slug === slug)?.key ?? null;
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
