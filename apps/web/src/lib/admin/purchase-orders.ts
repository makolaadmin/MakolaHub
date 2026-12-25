import type { DivisionCode } from "@makola/config";
import { formatCents, toCents } from "@makola/domain";
import { isDivision, type Show } from "./division";
import { formatQuantity } from "./stock";

/**
 * Purchase orders (ADR-115): what was asked of a supplier, before it arrives. The shapes
 * `api.purchase_orders`, `api.purchase_order` and `api.expected_orders` return; the database
 * works out the status from the deliveries, and leaves the costs out for those who only receive.
 */

export type OrderStatus = "draft" | "ordered" | "part" | "received" | "closed" | "cancelled";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "Draft",
  ordered: "Ordered",
  part: "Partly received",
  received: "Received",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const ORDER_STATUS_TONE: Record<OrderStatus, "good" | "warn" | "info" | "neutral"> = {
  draft: "neutral",
  ordered: "info",
  part: "warn",
  received: "good",
  closed: "neutral",
  cancelled: "neutral",
};

/** What the list can show. Open: ordered, and not all here yet. */
export const ORDER_FILTERS = [
  { value: "all", label: "All statuses" },
  { value: "open", label: "Still to come" },
  { value: "draft", label: "Drafts" },
  { value: "received", label: "Received" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number]["value"];

export const ORDERS_PER_PAGE = 50;
export const MAX_ORDER_LINES = 200;

export interface OrderRow {
  readonly id: string;
  readonly number: string;
  readonly supplier: string;
  readonly division: DivisionCode;
  readonly status: OrderStatus;
  /** When it was ordered; a draft, when it was made. */
  readonly at: string;
  readonly expectedOn: string | null;
  readonly items: number;
  /** Null when a cost is missing, or for those who see none. */
  readonly totalCents: number | null;
}

export interface OrderPage {
  readonly canOrder: boolean;
  readonly seesCosts: boolean;
  readonly total: number;
  readonly rows: readonly OrderRow[];
}

export interface OrderItem {
  readonly variantId: string | null;
  readonly name: string;
  readonly size: string | null;
  readonly unit: string;
}

export interface OrderLine extends OrderItem {
  readonly id: string;
  readonly quantity: number;
  readonly received: number;
  readonly unitCostCents: number | null;
  /** What the last invoice charged for it. */
  readonly invoiceCostCents: number | null;
}

export interface PurchaseOrder {
  readonly id: string;
  readonly number: string;
  readonly version: number;
  readonly status: OrderStatus;
  readonly outletId: string;
  readonly division: DivisionCode;
  readonly expectedOn: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly orderedAt: string | null;
  readonly cancelledReason: string | null;
  readonly who: string;
  readonly canOrder: boolean;
  readonly canReceive: boolean;
  readonly seesCosts: boolean;
  readonly supplier: {
    readonly id: string;
    readonly name: string;
    readonly contactName: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly accountNumber: string | null;
  };
  readonly lines: readonly OrderLine[];
  /** Came with it without being ordered. */
  readonly others: ReadonlyArray<OrderItem & { readonly id: string; readonly received: number }>;
  readonly deliveries: ReadonlyArray<{
    readonly id: string;
    readonly receivedAt: string;
    readonly who: string;
    readonly takenBack: boolean;
  }>;
}

/** An order still waited for, with what is left of each item: for Receive items, without costs. */
export interface ExpectedOrder {
  readonly id: string;
  readonly number: string;
  readonly supplierId: string;
  readonly division: DivisionCode;
  readonly lines: ReadonlyArray<OrderItem & { readonly left: number }>;
}

/** An item to order: a tracked one by its id, or anything else by its name. */
export interface NewOrderLine {
  readonly variantId: string | null;
  readonly name: string;
  readonly quantity: number;
  readonly unitCostCents: number | null;
}

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const cents = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const division = (value: unknown): DivisionCode => (isDivision(value) ? value : "kitchen");
const item = (raw: Raw): OrderItem => ({
  variantId: str(raw.variant_id),
  name: String(raw.name),
  size: str(raw.size),
  unit: String(raw.unit ?? "each"),
});

export function toOrderPage(raw: Raw): OrderPage {
  return {
    canOrder: raw.can_order === true,
    seesCosts: raw.sees_costs === true,
    total: Number(raw.total ?? 0),
    rows: list(raw.rows).map((r) => ({
      id: String(r.id),
      number: String(r.number),
      supplier: String(r.supplier),
      division: division(r.division),
      status: r.status as OrderStatus,
      at: String(r.at),
      expectedOn: str(r.expected_on),
      items: Number(r.items ?? 0),
      totalCents: cents(r.total_cents),
    })),
  };
}

export function toOrder(raw: Raw): PurchaseOrder {
  const supplier = (raw.supplier ?? {}) as Raw;
  return {
    id: String(raw.id),
    number: String(raw.number),
    version: Number(raw.version),
    status: raw.status as OrderStatus,
    outletId: String(raw.outlet_id),
    division: division(raw.division),
    expectedOn: str(raw.expected_on),
    note: str(raw.note),
    createdAt: String(raw.created_at),
    orderedAt: str(raw.ordered_at),
    cancelledReason: str(raw.cancelled_reason),
    who: str(raw.who) ?? "",
    canOrder: raw.can_order === true,
    canReceive: raw.can_receive === true,
    seesCosts: raw.sees_costs === true,
    supplier: {
      id: String(supplier.id),
      name: String(supplier.name),
      contactName: str(supplier.contact_name),
      phone: str(supplier.phone),
      email: str(supplier.email),
      accountNumber: str(supplier.account_number),
    },
    lines: list(raw.lines).map((l) => ({
      ...item(l),
      id: String(l.id),
      quantity: Number(l.quantity),
      received: Number(l.received ?? 0),
      unitCostCents: cents(l.unit_cost_cents),
      invoiceCostCents: cents(l.invoice_cost_cents),
    })),
    others: list(raw.others).map((o) => ({ ...item(o), id: String(o.id), received: Number(o.received) })),
    deliveries: list(raw.deliveries).map((d) => ({
      id: String(d.id),
      receivedAt: String(d.received_at),
      who: str(d.who) ?? "",
      takenBack: d.taken_back === true,
    })),
  };
}

export function toExpectedOrders(raw: unknown, of: DivisionCode): ExpectedOrder[] {
  return list(raw).map((o) => ({
    id: String(o.id),
    number: String(o.number),
    supplierId: String(o.supplier_id),
    division: of,
    lines: list(o.lines).map((l) => ({ ...item(l), left: Number(l.left) })),
  }));
}

/** What a quantity costs, rounded to the cent as the database does. */
export const lineCents = (quantity: number, unitCostCents: number): number =>
  Math.round(Number((quantity * unitCostCents).toFixed(3)));

/** The order's total; null while a cost is missing. */
export function orderCents(
  lines: ReadonlyArray<{ readonly quantity: number; readonly unitCostCents: number | null }>,
): number | null {
  if (!lines.length || lines.some((l) => l.unitCostCents === null)) return null;
  return lines.reduce((sum, l) => sum + lineCents(l.quantity, l.unitCostCents!), 0);
}

/** Of what was ordered, how much has not come. */
export const leftOf = (line: Pick<OrderLine, "quantity" | "received">): number =>
  Math.max(0, Number((line.quantity - line.received).toFixed(3)));

/** The invoice charged something else than was expected. */
export const costDiffers = (ordered: number | null, invoiced: number | null): boolean =>
  ordered !== null && invoiced !== null && ordered !== invoiced;

/** "Dec 26, 2026" for a day without a time ("2026-12-26"). */
export function dayText(date: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

export interface OrderSender {
  /** "Makola Kitchen" */
  readonly name: string;
  readonly address: string;
  readonly phone: string | null;
}

/** The order as a message, for WhatsApp or an email: what and how many, no costs. */
export function orderAsText(
  order: Pick<PurchaseOrder, "number" | "supplier" | "expectedOn" | "note" | "lines">,
  sender: OrderSender,
): string {
  const items = order.lines.map(
    (l) =>
      `${formatQuantity(l.quantity, l.unit)}${l.unit === "each" ? " x" : ""} ${[l.name, l.size].filter(Boolean).join(", ")}`,
  );
  return [
    [
      `${sender.name}: order ${order.number}`,
      `To: ${order.supplier.name}`,
      order.expectedOn && `For: ${dayText(order.expectedOn)}`,
    ],
    items,
    [order.note],
    [`Deliver to: ${sender.address}`, sender.phone],
  ]
    .map((part) => part.filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}

export interface OrderQuery {
  readonly q: string;
  readonly status: OrderFilter;
  readonly show: Show;
  readonly page: number;
}

export const orderFilter = (value: unknown): OrderFilter =>
  ORDER_FILTERS.find((f) => f.value === value)?.value ?? "all";

/** The list's address; what is left at its default is left out. */
export function ordersHref({ q, status, show, page }: Partial<OrderQuery>): string {
  const params = new URLSearchParams();
  if (q?.trim()) params.set("q", q.trim());
  if (status && status !== "all") params.set("status", status);
  if (show && show !== "all") params.set("show", show);
  if (page && page > 1) params.set("page", String(page));
  const s = params.toString();
  return s ? `/purchase-orders?${s}` : "/purchase-orders";
}

/** "$1.10", or "$4.50 per lb". */
export const costText = (unitCostCents: number, unit: string): string =>
  `${formatCents(toCents(unitCostCents))}${unit === "each" ? "" : ` per ${unit}`}`;
