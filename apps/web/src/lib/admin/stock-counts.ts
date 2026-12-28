import type { DivisionCode } from "@makola/config";
import { isDivision } from "./division";

/**
 * Counts made on the stock tablet (ADR-156): the shapes api.stock_counts and api.stock_count
 * return. Pure, and unit-tested (stock-counts.test.ts).
 */

type Raw = Record<string, unknown>;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type StockCountState = "open" | "waiting" | "applied" | "discarded" | "given_up";

export interface StockCountHead {
  readonly id: string;
  readonly state: StockCountState;
  readonly division: DivisionCode;
  readonly startedAt: string;
  readonly startedBy: string | null;
  readonly finishedAt: string | null;
  readonly finishedBy: string | null;
  readonly decidedBy: string | null;
  /** How many items were counted. */
  readonly items: number;
}

export interface StockCountLine {
  readonly variantId: string;
  readonly name: string;
  readonly size: string | null;
  readonly unit: string;
  /** What the system had; null when the item no longer tracks stock. */
  readonly expected: number | null;
  readonly counted: number;
  readonly change: number | null;
  readonly countedBy: string | null;
}

export interface StockCount extends StockCountHead {
  readonly canDecide: boolean;
  /** The largest differences first. */
  readonly lines: readonly StockCountLine[];
}

export interface StockCounts {
  readonly waiting: readonly StockCountHead[];
  readonly open: readonly StockCountHead[];
  readonly ended: readonly StockCountHead[];
}

export const NO_COUNTS: StockCounts = { waiting: [], open: [], ended: [] };

const toHead = (r: Raw): StockCountHead => ({
  id: String(r.id),
  state: String(r.state) as StockCountState,
  division: isDivision(r.division) ? r.division : "kitchen",
  startedAt: String(r.started_at),
  startedBy: str(r.started_by),
  finishedAt: str(r.finished_at),
  finishedBy: str(r.finished_by),
  decidedBy: str(r.decided_by),
  items: Number(r.items ?? 0),
});

export function toStockCounts(raw: unknown): StockCounts {
  const r = (raw ?? {}) as Raw;
  return {
    waiting: list(r.waiting).map(toHead),
    open: list(r.open).map(toHead),
    ended: list(r.ended).map(toHead),
  };
}

export function toStockCount(raw: unknown): StockCount {
  const r = (raw ?? {}) as Raw;
  return {
    ...toHead(r),
    canDecide: r.can_decide === true,
    lines: list(r.lines).map((l) => ({
      variantId: String(l.variant_id),
      name: String(l.name),
      size: str(l.size),
      unit: String(l.unit ?? "each"),
      expected: num(l.expected),
      counted: Number(l.counted),
      change: num(l.change),
      countedBy: str(l.counted_by),
    })),
  };
}

/** "All as expected", "1 item differs", "4 items differ". */
export function differences(lines: readonly StockCountLine[]): string {
  const n = lines.filter((l) => l.change !== null && l.change !== 0).length;
  return n === 0 ? "All as expected" : n === 1 ? "1 item differs" : `${n} items differ`;
}

/** Where a count opens over the Stock list; "all" is the list of them. */
export const stockCountPath = (id: string): string => `/stock?count=${encodeURIComponent(id)}`;
