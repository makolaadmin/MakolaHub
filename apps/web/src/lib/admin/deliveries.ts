import type { DivisionCode } from "@makola/config";
import { byBarcode } from "../barcode";
import { isDivision } from "./division";
import type { StockItem } from "./stock";

/**
 * Deliveries (ADR-112): what a supplier brought, recorded once with its invoice, and paid later
 * by a manager. The shapes `api.deliveries` and `api.delivery` return; the database leaves the
 * money out for those who do not pay.
 */

export type DeliveryStatus = "unpaid" | "part_paid" | "paid" | "cancelled";

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  unpaid: "Not paid",
  part_paid: "Part paid",
  paid: "Paid",
  cancelled: "Taken back",
};

export const DELIVERY_STATUS_TONE: Record<DeliveryStatus, "good" | "warn" | "neutral"> = {
  unpaid: "warn",
  part_paid: "warn",
  paid: "good",
  cancelled: "neutral",
};

export const PAYMENT_METHODS = ["cash", "check", "card", "bank", "zelle", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  check: "Check",
  card: "Card",
  bank: "Bank transfer",
  zelle: "Zelle",
  other: "Other",
};

export interface DeliveryRow {
  readonly id: string;
  readonly receivedAt: string;
  readonly invoiceNumber: string | null;
  readonly division: DivisionCode;
  readonly items: number;
  readonly who: string;
  /** Null for those who do not pay, unless it was taken back. */
  readonly status: DeliveryStatus | null;
  readonly totalCents: number | null;
}

export interface DeliveryPage {
  readonly rows: readonly DeliveryRow[];
  readonly total: number;
}

export interface DeliveryLine {
  readonly id: string;
  readonly name: string;
  readonly size: string | null;
  readonly quantity: number;
  readonly unit: string;
  readonly unitCostCents: number | null;
  /** What its purchase order expected it to cost, for those who pay (ADR-115). */
  readonly orderedCostCents: number | null;
  /** False for ingredients and supplies, listed by name: no stock moved for them. */
  readonly inStock: boolean;
}

export interface DeliveryPayment {
  readonly id: string;
  readonly amountCents: number;
  readonly method: PaymentMethod;
  readonly paidOn: string;
  readonly reference: string | null;
  readonly who: string;
  /** A check kept at the shop until the supplier collects it (ADR-134). */
  readonly waitingPickup: boolean;
  readonly pickedUpAt: string | null;
  /** Who took the check, as the person handing it over typed it. */
  readonly pickedUpName: string | null;
  /** The invoices one payment covered: more than 1 when one check paid several. */
  readonly invoices: number;
}

export interface Delivery extends Omit<DeliveryRow, "items"> {
  readonly note: string | null;
  readonly supplier: string;
  /** The purchase order it answers (ADR-115). */
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly cancelledReason: string | null;
  readonly canPay: boolean;
  readonly canCancel: boolean;
  /** Its invoice may be scanned now: by those who take deliveries in or pay them (ADR-134). */
  readonly canAddInvoice: boolean;
  readonly outletId: string;
  readonly paidCents: number;
  /** The invoice's pages: storage paths. */
  readonly files: readonly string[];
  readonly lines: readonly DeliveryLine[];
  readonly payments: readonly DeliveryPayment[];
}

/** An item to send: a tracked one by its id, or anything else by its name. */
export interface NewLine {
  readonly variantId: string | null;
  readonly name: string;
  readonly quantity: number;
}

/** Deliveries a page, as api.deliveries returns them. */
export const DELIVERIES_PER_PAGE = 50;
/** Pages an invoice may have, and items a delivery may list. */
export const MAX_INVOICE_PAGES = 10;
export const MAX_DELIVERY_LINES = 200;

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const cents = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function toRow(raw: Raw): Omit<DeliveryRow, "items"> {
  return {
    id: String(raw.id),
    receivedAt: String(raw.received_at),
    invoiceNumber: str(raw.invoice_number),
    division: isDivision(raw.division) ? raw.division : "kitchen",
    who: str(raw.who) ?? "",
    status: str(raw.status) as DeliveryStatus | null,
    totalCents: cents(raw.total_cents),
  };
}

export function toDeliveries(raw: Raw): DeliveryPage {
  return {
    total: Number(raw.total ?? 0),
    rows: list(raw.rows).map((r) => ({ ...toRow(r), items: Number(r.items ?? 0) })),
  };
}

export function toDelivery(raw: Raw): Delivery {
  const order = raw.order as Raw | null | undefined;
  return {
    ...toRow(raw),
    note: str(raw.note),
    supplier: String(raw.supplier),
    order: order ? { id: String(order.id), number: String(order.number) } : null,
    cancelledReason: str(raw.cancelled_reason),
    canPay: raw.can_pay === true,
    canCancel: raw.can_cancel === true,
    canAddInvoice: raw.can_add_invoice === true,
    outletId: String(raw.outlet_id ?? ""),
    paidCents: cents(raw.paid_cents) ?? 0,
    files: (Array.isArray(raw.files) ? raw.files : []).map(String),
    lines: list(raw.lines).map((l) => ({
      id: String(l.id),
      name: String(l.name),
      size: str(l.size),
      quantity: Number(l.quantity),
      unit: String(l.unit ?? "each"),
      unitCostCents: cents(l.unit_cost_cents),
      orderedCostCents: cents(l.ordered_cost_cents),
      inStock: l.in_stock !== false,
    })),
    payments: list(raw.payments).map((p) => ({
      id: String(p.id),
      amountCents: Number(p.amount_cents),
      method: p.method as PaymentMethod,
      paidOn: String(p.paid_on),
      reference: str(p.reference),
      who: str(p.who) ?? "",
      waitingPickup: p.waiting_pickup === true,
      pickedUpAt: str(p.picked_up_at),
      pickedUpName: str(p.picked_up_name),
      invoices: Number(p.invoices ?? 1),
    })),
  };
}

/** The item whose barcode or SKU was scanned or typed whole. */
export function itemByCode(items: readonly StockItem[], code: string): StockItem | undefined {
  const text = code.trim().toLowerCase();
  if (!text) return undefined;
  return byBarcode(items, (i) => i.barcode, text) ?? items.find((i) => i.sku?.toLowerCase() === text);
}

/** The items to offer while someone types: every word is in the name or the size. */
export function matchItems(items: readonly StockItem[], query: string, most = 6): readonly StockItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return items
    .filter((i) => {
      const text = `${i.name} ${i.size ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, most);
}

/** Dollars typed as cents: null when left empty, undefined when it is not an amount. */
export function parseMoney(value: string): number | null | undefined {
  const text = value.replace(/[$,\s]/g, "");
  if (!text) return null;
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : undefined;
}

/** A new id for a form, so sending it twice records it once. `crypto.randomUUID` needs https. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
