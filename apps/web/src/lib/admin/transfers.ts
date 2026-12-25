import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, isDivision } from "./division";

/**
 * Transfers (ADR-119): stock that moved between the Kitchen and the Store without being sold.
 * The shapes `api.stock_transfers` and `api.stock_transfer` return; the database moves the
 * stock, and leaves the costs out for those who neither order nor pay.
 */

export const TRANSFERS_PER_PAGE = 50;
export const MAX_TRANSFER_LINES = 200;

export interface TransferItem {
  readonly name: string;
  readonly size: string | null;
  readonly unit: string;
}

export interface TransferRow {
  readonly id: string;
  readonly at: string;
  readonly from: DivisionCode;
  readonly to: DivisionCode;
  readonly items: number;
  readonly first: TransferItem;
  readonly who: string;
  readonly undone: boolean;
  /** Null when no price was entered for one of its items, or for those who see none. */
  readonly totalCents: number | null;
}

/** A way the person may move stock. */
export interface TransferRoute {
  readonly from: DivisionCode;
  readonly fromOutletId: string;
  readonly to: DivisionCode;
  readonly toOutletId: string;
}

export interface TransferPage {
  readonly seesCosts: boolean;
  readonly total: number;
  readonly routes: readonly TransferRoute[];
  readonly rows: readonly TransferRow[];
}

export interface TransferLine extends TransferItem {
  readonly variantId: string;
  readonly quantity: number;
  /** Added to the other side's count; when it does not count the item, it was used there. */
  readonly added: boolean;
  /** The last price paid for one before it moved. */
  readonly unitCostCents: number | null;
}

export interface Transfer {
  readonly id: string;
  readonly at: string;
  readonly from: DivisionCode;
  readonly to: DivisionCode;
  readonly who: string;
  readonly note: string | null;
  readonly undoneAt: string | null;
  readonly undoneBy: string;
  readonly canUndo: boolean;
  readonly seesCosts: boolean;
  readonly lines: readonly TransferLine[];
}

export interface TransferQuery {
  readonly q: string;
  /** The side it left; null for both. */
  readonly from: DivisionCode | null;
  readonly page: number;
}

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const cents = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const side = (value: unknown): DivisionCode => (isDivision(value) ? value : "kitchen");
const item = (raw: Raw): TransferItem => ({
  name: String(raw.name ?? ""),
  size: str(raw.size),
  unit: String(raw.unit ?? "each"),
});

export function toTransferPage(raw: Raw): TransferPage {
  return {
    seesCosts: raw.sees_costs === true,
    total: Number(raw.total ?? 0),
    routes: list(raw.from).flatMap((f) =>
      list(f.to).map((t) => ({
        from: side(f.division),
        fromOutletId: String(f.outlet_id),
        to: side(t.division),
        toOutletId: String(t.outlet_id),
      })),
    ),
    rows: list(raw.rows).map((r) => ({
      id: String(r.id),
      at: String(r.at),
      from: side(r.from),
      to: side(r.to),
      items: Number(r.items ?? 0),
      first: item((r.first ?? {}) as Raw),
      who: str(r.who) ?? "",
      undone: r.undone === true,
      totalCents: cents(r.total_cents),
    })),
  };
}

export function toTransfer(raw: Raw): Transfer {
  return {
    id: String(raw.id),
    at: String(raw.at),
    from: side(raw.from),
    to: side(raw.to),
    who: str(raw.who) ?? "",
    note: str(raw.note),
    undoneAt: str(raw.undone_at),
    undoneBy: str(raw.undone_who) ?? "",
    canUndo: raw.can_undo === true,
    seesCosts: raw.sees_costs === true,
    lines: list(raw.lines).map((l) => ({
      ...item(l),
      variantId: String(l.variant_id),
      quantity: Number(l.quantity),
      added: l.added === true,
      unitCostCents: cents(l.unit_cost_cents),
    })),
  };
}

/** "Store to Kitchen". */
export const routeLabel = (route: { from: DivisionCode; to: DivisionCode }): string =>
  `${DIVISION_WORDS[route.from].name} to ${DIVISION_WORDS[route.to].name}`;

/** "Basmati rice, 5 lb bag and 2 more". */
export function itemsLabel(row: Pick<TransferRow, "first" | "items">): string {
  const first = [row.first.name, row.first.size].filter(Boolean).join(", ");
  return row.items > 1 ? `${first} and ${row.items - 1} more` : first;
}

export const lineCents = (line: Pick<TransferLine, "quantity" | "unitCostCents">): number | null =>
  line.unitCostCents === null ? null : Math.round(line.quantity * line.unitCostCents);

/** What it all cost; null when the price of one item is not known. */
export function transferCents(lines: ReadonlyArray<Pick<TransferLine, "quantity" | "unitCostCents">>): number | null {
  let sum = 0;
  for (const line of lines) {
    const cost = lineCents(line);
    if (cost === null) return null;
    sum += cost;
  }
  return lines.length ? sum : null;
}

export const transferFrom = (value: unknown): DivisionCode | null => (isDivision(value) ? value : null);

/** The list for a choice of filters; the first page of everything is the plain address. */
export function transfersHref({ q, from, page }: Partial<TransferQuery>): string {
  const query = new URLSearchParams();
  if (q?.trim()) query.set("q", q.trim());
  if (from) query.set("from", from);
  if (page && page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `/transfers?${text}` : "/transfers";
}
