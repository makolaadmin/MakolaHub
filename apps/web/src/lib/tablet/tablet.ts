import type { DivisionCode } from "@makola/config";
import { adminColor, type AdminColor } from "../admin/color";
import { isDivision } from "../admin/division";
import { toExpectedOrders, type ExpectedOrder } from "../admin/purchase-orders";
import type { StockItem, StockLevels, StockMode } from "../admin/stock";
import type { SupplierChoice } from "../admin/suppliers";

/**
 * The stock tablet (ADR-156): the shapes api.tablet_state and api.tablet_call return, and
 * the words for a refused PIN. Pure, and unit-tested (tablet.test.ts).
 */

type Raw = Record<string, unknown>;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const division = (v: unknown): DivisionCode => (isDivision(v) ? v : "kitchen");

export interface TabletPerson {
  readonly id: string;
  readonly name: string;
  readonly hasPin: boolean;
}

export interface TabletState {
  readonly name: string;
  readonly timeZone: string;
  readonly color: AdminColor;
  /** Who is at the tablet; null when it is locked. */
  readonly person: { readonly id: string; readonly name: string } | null;
  readonly people: readonly TabletPerson[];
}

/** What the browser may know of the tablet: never a username. */
export function toTabletState(raw: unknown): TabletState {
  const r = (raw ?? {}) as Raw;
  const person = r.person as Raw | null | undefined;
  return {
    name: String(r.name ?? ""),
    timeZone: str(r.time_zone) ?? "UTC",
    color: adminColor(r.color),
    person: person ? { id: String(person.id), name: String(person.name) } : null,
    people: list(r.people).map((p) => ({ id: String(p.id), name: String(p.name), hasPin: p.has_pin === true })),
  };
}

export interface TabletHome {
  readonly receive: boolean;
  /** The outlets the person may count, and the count going on at each. */
  readonly counts: ReadonlyArray<{
    readonly outletId: string;
    readonly division: DivisionCode;
    readonly open: { readonly counted: number; readonly startedBy: string | null } | null;
  }>;
  /** Null: they do not check rooms. */
  readonly rooms: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly open: { readonly found: number; readonly listed: number } | null;
  }> | null;
}

export function toTabletHome(raw: unknown): TabletHome {
  const r = (raw ?? {}) as Raw;
  return {
    receive: r.receive === true,
    counts: list(r.count).map((c) => {
      const open = c.open as Raw | null;
      return {
        outletId: String(c.outlet_id),
        division: division(c.division),
        open: open ? { counted: Number(open.items ?? 0), startedBy: str(open.started_by) } : null,
      };
    }),
    rooms: Array.isArray(r.rooms)
      ? list(r.rooms).map((p) => {
          const counts = (p.open as Raw | null)?.counts as Raw | undefined;
          return {
            id: String(p.id),
            name: String(p.name),
            open: counts ? { found: Number(counts.found ?? 0), listed: Number(counts.listed ?? 0) } : null,
          };
        })
      : null,
  };
}

/** An item to choose from. The tablet is never told how many there should be, so it holds none. */
const toItem = (i: Raw): StockItem => ({
  offeringId: String(i.offering_id),
  variantId: String(i.variant_id),
  name: String(i.name),
  size: str(i.size),
  mode: String(i.mode) as StockMode,
  unit: String(i.unit ?? "each"),
  onHand: 0,
  lowStockAt: null,
  updatedAt: null,
  barcode: str(i.barcode),
  sku: str(i.sku),
});

export interface Receiving {
  readonly stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  readonly suppliers: readonly SupplierChoice[];
  readonly orders: readonly ExpectedOrder[];
}

export function toReceiving(raw: unknown): Receiving {
  const r = (raw ?? {}) as Raw;
  const outlets = list(r.outlets);
  return {
    stock: outlets.map((o) => ({
      division: division(o.division),
      levels: { outletId: String(o.outlet_id), canReceive: true, canAdjust: false, items: list(o.items).map(toItem) },
    })),
    suppliers: list(r.suppliers).map((s) => ({ id: String(s.id), name: String(s.name) })),
    orders: outlets.flatMap((o) => toExpectedOrders(o.orders, division(o.division))),
  };
}

export type CountState = "open" | "waiting" | "applied" | "discarded" | "given_up";

export interface CountedLine {
  readonly variantId: string;
  readonly counted: number;
  readonly countedBy: string | null;
}

export interface CountProgress {
  readonly id: string;
  readonly state: CountState;
  readonly division: DivisionCode;
  /** The latest first. */
  readonly lines: readonly CountedLine[];
}

export function toCountProgress(raw: unknown): CountProgress {
  const r = (raw ?? {}) as Raw;
  return {
    id: String(r.id),
    state: String(r.state) as CountState,
    division: division(r.division),
    lines: list(r.lines).map((l) => ({
      variantId: String(l.variant_id),
      counted: Number(l.counted),
      countedBy: str(l.counted_by),
    })),
  };
}

export const toCountItems = (raw: unknown): StockItem[] => list((raw as Raw | null)?.stock).map(toItem);

/** Why a PIN did not open the tablet. `newPin`: it needs a new one, with the person's password. */
export function pinRefusal(error: unknown): { error: string; newPin: boolean } {
  switch (error) {
    case "wrong":
      return { error: "Wrong PIN", newPin: false };
    case "wait":
      return { error: "Too many wrong tries. Wait 15 minutes, or set a new PIN.", newPin: false };
    case "new_pin":
      return { error: "Set a new PIN to go on.", newPin: true };
    default:
      return { error: "You can't use this tablet now.", newPin: false };
  }
}

/** One key of the number pad: digits, one point, and back. */
export function pressNumber(value: string, key: string, decimals: boolean): string {
  if (key === "back") return value.slice(0, -1);
  if (key === ".") return decimals && !value.includes(".") ? `${value || "0"}.` : value;
  if (!/^\d$/.test(key)) return value;
  const next = value === "0" ? key : value + key;
  // At most 99,999, and thousandths.
  return /^\d{1,5}(\.\d{0,3})?$/.test(next) ? next : value;
}
