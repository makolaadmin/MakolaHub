"use server";

import { randomUUID } from "node:crypto";
import { requireWorkspace } from "@/lib/auth/staff";
import { processPaper } from "./asset-files";
import {
  MAX_DELIVERY_LINES,
  MAX_INVOICE_PAGES,
  PAYMENT_METHODS,
  type Delivery,
  type DeliveryPage,
  type NewLine,
  type PaymentMethod,
} from "./deliveries";
import { INVOICE_BUCKET, loadDeliveries, loadDelivery } from "./deliveries-server";
import { ADMIN_DIVISION_KEYS, refreshDivisions } from "./division-server";
import { ImageRejected } from "./image";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Deliveries (ADR-112). The database checks every permission (inventory.receive to record one,
 * inventory.pay with the authenticator code for its money, inventory.adjust to take it back) and
 * every value; these shape the request and turn its answer into a sentence, with the field it
 * is about.
 */

export type DeliveryField =
  "supplier" | "invoice" | "total" | "amount" | "method" | "paid_on" | "reason" | "reference" | "name";

export interface DeliveryActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly field?: DeliveryField;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const reload = { ok: false, error: "Reload the page and try again." } as const;
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function refusal(message: string): DeliveryActionResult {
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

const client = async () => (await requireWorkspace(ADMIN_DIVISION_KEYS)).context.client;

/** One page of an invoice, a photo or a PDF, stored before its delivery is recorded. */
export async function uploadInvoicePage(
  form: FormData,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const outletId = form.get("outletId");
  const file = form.get("file");
  if (!isId(outletId) || !(file instanceof File)) return reload;
  let page;
  try {
    page = await processPaper(file);
  } catch (error) {
    return { ok: false, error: error instanceof ImageRejected ? error.message : "The invoice could not be read." };
  }
  const path = `deliveries/${outletId}/${randomUUID()}.${page.extension}`;
  const { error } = await (
    await client()
  ).storage
    .from(INVOICE_BUCKET)
    .upload(path, page.data, { contentType: page.contentType, upsert: false });
  return error ? { ok: false, error: "The invoice could not be saved. Try again." } : { ok: true, path };
}

/** What arrived and the scan of its invoice; its number, total and costs come later. */
export async function receiveDelivery(input: {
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
}): Promise<DeliveryActionResult> {
  if (!isId(input.id) || !isId(input.outletId) || (input.supplierId !== null && !isId(input.supplierId))) return reload;
  if (input.orderId !== null && !isId(input.orderId)) return reload;
  if (!Array.isArray(input.lines) || input.lines.length > MAX_DELIVERY_LINES) return reload;
  if (!Array.isArray(input.files) || input.files.length > MAX_INVOICE_PAGES) return reload;
  const { error } = await (
    await client()
  ).rpc("receive_delivery", {
    p: {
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
    },
  });
  if (error) return refusal(error.message);
  // A sold-out item comes back on the menu, the Store and the till.
  refreshDivisions();
  return { ok: true };
}

export async function openDelivery(
  id: string,
): Promise<{ ok: true; delivery: Delivery; links: Record<string, string> } | { ok: false; error: string }> {
  if (!isId(id)) return reload;
  const loaded = await loadDelivery(await client(), id);
  return loaded.ok ? { ok: true, ...loaded.value } : { ok: false, error: "The delivery could not be opened." };
}

export async function supplierDeliveries(input: {
  supplierId: string;
  toPay: boolean;
  page: number;
}): Promise<({ ok: true } & DeliveryPage) | { ok: false; error: string }> {
  if (!isId(input.supplierId) || !Number.isInteger(input.page) || input.page < 1 || input.page > 9999) return reload;
  const loaded = await loadDeliveries(await client(), { ...input, toPay: input.toPay === true });
  return loaded.ok ? { ok: true, ...loaded.value } : { ok: false, error: "The deliveries could not be loaded." };
}

/** The invoice read off its scan: its number, its total and what each item cost. */
export async function checkDelivery(input: {
  id: string;
  invoiceNumber: string;
  totalCents: number | null;
  costs: ReadonlyArray<{ id: string; cents: number | null }>;
}): Promise<DeliveryActionResult> {
  if (!isId(input.id) || !Array.isArray(input.costs) || input.costs.length > MAX_DELIVERY_LINES) return reload;
  if (!input.costs.every((c) => isId(c?.id))) return reload;
  const { error } = await (
    await client()
  ).rpc("check_delivery", {
    p: {
      id: input.id,
      invoice_number: text(input.invoiceNumber, 60),
      total_cents: input.totalCents,
      costs: input.costs.map((c) => ({ id: c.id, unit_cost_cents: c.cents })),
    },
  });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

/** Records a payment that was made. No money moves here. */
export async function payDelivery(input: {
  id: string;
  deliveryId: string;
  totalCents: number;
  amountCents: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string;
}): Promise<DeliveryActionResult> {
  if (!isId(input.id) || !isId(input.deliveryId)) return reload;
  if (!PAYMENT_METHODS.includes(input.method)) return { ok: false, field: "method", error: "Say how it was paid" };
  const { error } = await (
    await client()
  ).rpc("pay_delivery", {
    p: {
      id: input.id,
      delivery_id: input.deliveryId,
      total_cents: input.totalCents,
      amount_cents: input.amountCents,
      method: input.method,
      paid_on: String(input.paidOn).slice(0, 10),
      reference: text(input.reference, 80),
    },
  });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

export async function removeDeliveryPayment(input: { id: string; reason: string }): Promise<DeliveryActionResult> {
  if (!isId(input.id)) return reload;
  const { error } = await (
    await client()
  ).rpc("remove_delivery_payment", { p: { id: input.id, reason: text(input.reason, 300) } });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

/** Takes back a delivery that was recorded wrongly: its stock comes off again. */
export async function cancelDelivery(input: { id: string; reason: string }): Promise<DeliveryActionResult> {
  if (!isId(input.id)) return reload;
  const { error } = await (
    await client()
  ).rpc("cancel_delivery", { p: { id: input.id, reason: text(input.reason, 300) } });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

/** The invoice scanned after its delivery was recorded (ADR-134): its pages join any already there. */
export async function addDeliveryInvoice(input: {
  deliveryId: string;
  files: readonly string[];
}): Promise<DeliveryActionResult> {
  if (!isId(input.deliveryId) || !Array.isArray(input.files) || input.files.length > MAX_INVOICE_PAGES) return reload;
  const { error } = await (
    await client()
  ).rpc("add_delivery_invoice", { p: { delivery_id: input.deliveryId, files: input.files.map(String) } });
  return error ? refusal(error.message) : { ok: true };
}

/**
 * One payment, mostly one check, for several of a supplier's invoices (ADR-134): spread over
 * them oldest first. Each invoice carries its total, known or read off it now. No money moves.
 */
export async function paySuppliers(input: {
  id: string;
  supplierId: string;
  amountCents: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string;
  invoices: ReadonlyArray<{ id: string; totalCents: number }>;
}): Promise<DeliveryActionResult> {
  if (!isId(input.id) || !isId(input.supplierId) || !Array.isArray(input.invoices)) return reload;
  if (input.invoices.length === 0 || input.invoices.length > 100 || !input.invoices.every((i) => isId(i?.id))) {
    return reload;
  }
  if (!PAYMENT_METHODS.includes(input.method)) return { ok: false, field: "method", error: "Say how it was paid" };
  const { error } = await (
    await client()
  ).rpc("pay_suppliers", {
    p: {
      id: input.id,
      supplier_id: input.supplierId,
      amount_cents: input.amountCents,
      method: input.method,
      paid_on: String(input.paidOn).slice(0, 10),
      reference: text(input.reference, 80),
      deliveries: input.invoices.map((i) => ({ id: i.id, total_cents: i.totalCents })),
    },
  });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true };
}

/** A check waiting at the shop was collected: who took it (ADR-134). */
export async function checkPickedUp(input: { id: string; name: string }): Promise<DeliveryActionResult> {
  if (!isId(input.id)) return reload;
  const { error } = await (await client()).rpc("check_picked_up", { p: { id: input.id, name: text(input.name, 80) } });
  return error ? refusal(error.message) : { ok: true };
}
