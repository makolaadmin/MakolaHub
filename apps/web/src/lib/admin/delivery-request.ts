import { MAX_DELIVERY_LINES, MAX_INVOICE_PAGES, type NewLine } from "./deliveries";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * What a delivery's requests and refusals look like, for Admin's actions (delivery-actions.ts)
 * and the stock tablet's (lib/tablet, ADR-156).
 */

export type DeliveryField =
  "supplier" | "invoice" | "total" | "amount" | "method" | "paid_on" | "reason" | "reference" | "name";

export interface DeliveryActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly field?: DeliveryField;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
export const reload = { ok: false, error: "Reload the page and try again." } as const;
export const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function refusal(message: string): DeliveryActionResult {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ").trim();
  const named = /^(supplier|invoice|total|amount|method|paid_on|reason|reference|name): (.+)$/.exec(detail);
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: "You don't have permission to do this here." };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: "It is no longer there. Reload the page." };
    case "MAKOLA_INVALID_INPUT":
      return named
        ? { ok: false, field: named[1] as DeliveryField, error: sentence(named[2]!) }
        : {
            ok: false,
            error: detail ? `${sentence(detail.replace(/^(items|files|order): /, ""))}.` : "Check the details.",
          };
    default:
      reportUnexpected("admin/delivery-actions", message);
      return { ok: false, error: "Something went wrong. Nothing was saved. Try again." };
  }
}

export interface NewDelivery {
  id: string;
  outletId: string;
  supplierId: string | null;
  /** A supplier not listed yet. */
  supplierName: string;
  /** The purchase order it answers (ADR-115). */
  orderId: string | null;
  note: string;
  files: readonly string[];
  lines: readonly NewLine[];
}

/** What `api.receive_delivery` takes, or null when the form sent something it never holds. */
export function deliveryRequest(input: NewDelivery) {
  if (!isId(input.id) || !isId(input.outletId) || (input.supplierId !== null && !isId(input.supplierId))) return null;
  if (input.orderId !== null && !isId(input.orderId)) return null;
  if (!Array.isArray(input.lines) || input.lines.length > MAX_DELIVERY_LINES) return null;
  if (!Array.isArray(input.files) || input.files.length > MAX_INVOICE_PAGES) return null;
  return {
    id: input.id,
    outlet_id: input.outletId,
    ...(input.supplierId ? { supplier_id: input.supplierId } : { supplier_name: text(input.supplierName, 120) }),
    ...(input.orderId ? { order_id: input.orderId } : {}),
    note: text(input.note, 500),
    files: input.files.map(String),
    items: input.lines.map((l) => ({
      ...(l.variantId ? { variant_id: String(l.variantId) } : { name: text(l.name, 120) }),
      quantity: Number(l.quantity),
    })),
  };
}
