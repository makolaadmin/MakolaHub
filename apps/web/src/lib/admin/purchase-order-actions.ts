"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS, refreshDivisions } from "./division-server";
import { MAX_ORDER_LINES, type NewOrderLine } from "./purchase-orders";
import { loadOrder } from "./purchase-orders-server";
import type { SupplierItem } from "./suppliers";
import { loadSupplier } from "./suppliers-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Purchase orders (ADR-115). The database checks inventory.order (with the authenticator code)
 * and every value; these shape the request and turn its answer into a sentence, with the field
 * it is about. Nothing is sent to a supplier from here.
 */

export type OrderField = "supplier" | "expected" | "items" | "reason";
export type OrderActionResult =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly error: string; readonly field?: OrderField };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const reload = { ok: false, error: "Reload the page and try again." } as const;
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function refusal(message: string): OrderActionResult {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ").trim();
  const named = /^(supplier|expected|items|reason): (.+)$/.exec(detail);
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: "You don't have permission to do this here." };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: "It is no longer there. Reload the page." };
    case "MAKOLA_INVALID_INPUT":
      return named
        ? { ok: false, field: named[1] as OrderField, error: sentence(named[2]!) }
        : { ok: false, error: detail ? `${sentence(detail)}.` : "Check the details." };
    default:
      reportUnexpected("admin/purchase-order-actions", message);
      return { ok: false, error: "Something went wrong. Nothing was saved. Try again." };
  }
}

const client = async () => (await requireWorkspace(ADMIN_DIVISION_KEYS)).context.client;

/** What the person's outlets got from a supplier before, with the last cost: what they are likely to order. */
export async function usualItems(supplierId: string): Promise<readonly SupplierItem[]> {
  if (!isId(supplierId)) return [];
  const loaded = await loadSupplier(await client(), supplierId);
  return loaded.ok ? loaded.value.items : [];
}

export interface OrderInput {
  readonly id: string;
  readonly outletId: string;
  readonly supplierId: string | null;
  /** A supplier not listed yet. */
  readonly supplierName: string;
  readonly expectedOn: string;
  readonly note: string;
  /** The version being changed; null for a new order. */
  readonly version: number | null;
  readonly lines: readonly NewOrderLine[];
}

export async function savePurchaseOrder(input: OrderInput): Promise<OrderActionResult> {
  if (!isId(input.id) || !isId(input.outletId) || (input.supplierId !== null && !isId(input.supplierId))) return reload;
  if (!Array.isArray(input.lines) || input.lines.length > MAX_ORDER_LINES) return reload;
  return save(await client(), input, false);
}

async function save(
  db: Awaited<ReturnType<typeof client>>,
  input: OrderInput,
  order: boolean,
): Promise<OrderActionResult> {
  const { error } = await db.rpc("save_purchase_order", {
    p: {
      id: input.id,
      outlet_id: input.outletId,
      ...(input.supplierId ? { supplier_id: input.supplierId } : { supplier_name: text(input.supplierName, 120) }),
      expected_on: text(input.expectedOn, 10),
      note: text(input.note, 500),
      ...(input.version === null ? {} : { version: Number(input.version) }),
      order,
      items: input.lines.map((l) => ({
        ...(l.variantId ? { variant_id: String(l.variantId) } : { name: text(l.name, 120) }),
        quantity: Number(l.quantity),
        unit_cost_cents: l.unitCostCents,
      })),
    },
  });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true, id: input.id };
}

/** A draft was given to the supplier: it is expected from now on. `version` is the one on the person's screen. */
export async function markOrdered(input: { id: string; version: number }): Promise<OrderActionResult> {
  if (!isId(input.id)) return reload;
  const db = await client();
  const found = await loadOrder(db, input.id);
  if (!found.ok) return refusal(found.missing ? "MAKOLA_NOT_FOUND" : "");
  const o = found.value;
  return save(
    db,
    {
      id: o.id,
      outletId: o.outletId,
      supplierId: o.supplier.id,
      supplierName: "",
      expectedOn: o.expectedOn ?? "",
      note: o.note ?? "",
      version: input.version,
      lines: o.lines,
    },
    true,
  );
}

/** Cancels an order, closes one whose rest is not coming, or opens it again. */
export async function endOrder(input: {
  id: string;
  to: "cancelled" | "closed" | "open";
  reason?: string;
}): Promise<OrderActionResult> {
  if (!isId(input.id) || !["cancelled", "closed", "open"].includes(input.to)) return reload;
  const { error } = await (
    await client()
  ).rpc("end_purchase_order", { p: { id: input.id, to: input.to, reason: text(input.reason, 300) } });
  if (error) return refusal(error.message);
  refreshDivisions();
  return { ok: true, id: input.id };
}
