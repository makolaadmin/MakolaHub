"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS, refreshDivisions } from "./division-server";
import { isDivision } from "./division";
import type { ActivityKind, MovementPage, StockMovement, StockOutlet } from "./stock";
import { toStockCount, type StockCount } from "./stock-counts";
import { loadStockActivity, loadStockHistory } from "./stock-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Stock writes (M3.7, ADR-080): waste, counts and the low-stock line; deliveries have their own
 * (ADR-112). The database checks inventory.adjust, with the authenticator code, at the outlet,
 * and every quantity; these only shape the request and turn its answer into a sentence.
 */

export interface StockActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly onHand?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ").trim();
  const sentence = detail ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}.` : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return "You don't have permission to change stock. Managers change it with the authenticator code.";
    case "MAKOLA_INVALID_INPUT":
      return sentence || "Check the details.";
    case "MAKOLA_STALE":
      return "This count was dealt with already. Reload the page.";
    case "MAKOLA_OUT_OF_STOCK":
      return "There is not that much on hand.";
    default:
      reportUnexpected("admin/stock-actions", message);
      return "Something went wrong. Nothing was saved. Try again.";
  }
}

async function call(fn: string, p: Record<string, unknown>): Promise<StockActionResult> {
  if (!UUID.test(String(p.outlet_id)) || !UUID.test(String(p.variant_id))) {
    return { ok: false, error: "Reload the page and try again." };
  }
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data, error } = await context.client.rpc(fn as "adjust_stock", { p: p as never });
  if (error) return { ok: false, error: friendly(error.message) };
  // A sold-out item comes back on the menu, the Store and the till, or goes off them.
  refreshDivisions();
  const onHand = (data as { on_hand?: number } | null)?.on_hand;
  return { ok: true, ...(onHand !== undefined ? { onHand: Number(onHand) } : {}) };
}

/** What was thrown away or broken, with the reason. A wrong number is put right with a count. */
export async function wasteStock(input: {
  outletId: string;
  variantId: string;
  quantity: number;
  note: string;
}): Promise<StockActionResult> {
  return call("adjust_stock", {
    outlet_id: input.outletId,
    variant_id: input.variantId,
    kind: "waste",
    quantity: input.quantity,
    note: input.note.trim().slice(0, 500),
  });
}

export async function countStock(input: {
  outletId: string;
  variantId: string;
  counted: number;
}): Promise<StockActionResult> {
  return call("count_stock", { outlet_id: input.outletId, variant_id: input.variantId, counted: input.counted });
}

export async function setLowStock(input: {
  outletId: string;
  variantId: string;
  lowStockAt: number | null;
}): Promise<StockActionResult> {
  if (!UUID.test(input.outletId) || !UUID.test(input.variantId)) return { ok: false, error: "Reload the page." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc("set_low_stock", {
    p: { outlet_id: input.outletId, variant_id: input.variantId, low_stock_at: input.lowStockAt },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  refreshDivisions();
  return { ok: true };
}

/** A size's latest changes, for its panel. */
export async function stockActivity(input: {
  outletId: string;
  variantId: string;
}): Promise<{ ok: true; rows: StockMovement[]; more: boolean } | { ok: false; error: string }> {
  if (!UUID.test(input.outletId) || !UUID.test(input.variantId)) return { ok: false, error: "Reload the page." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const result = await loadStockActivity(context.client, input.outletId, input);
  return result.ok ? result : { ok: false, error: "The history could not be loaded." };
}

/** A page of stock changes, for the history. The database checks inventory.view at every outlet. */
export async function stockHistory(input: {
  outlets: readonly StockOutlet[];
  kind?: ActivityKind;
  page: number;
}): Promise<({ ok: true } & MovementPage) | { ok: false; error: string }> {
  const outlets = Array.isArray(input.outlets) ? input.outlets.slice(0, 10) : [];
  if (
    !outlets.length ||
    !outlets.every((o) => UUID.test(String(o?.id)) && isDivision(o.division)) ||
    !Number.isInteger(input.page) ||
    input.page < 1 ||
    input.page > 9999
  ) {
    return { ok: false, error: "Reload the page." };
  }
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const result = await loadStockHistory(context.client, outlets, { kind: input.kind, page: input.page });
  return result.ok ? result : { ok: false, error: "The history could not be loaded." };
}

/** One count made on the stock tablet (ADR-156), line by line. */
export async function readStockCount(
  id: string,
): Promise<{ ok: true; count: StockCount } | { ok: false; error: string }> {
  if (!UUID.test(id)) return { ok: false, error: "This count was not found." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data, error } = await context.client.rpc("stock_count", { p_id: id });
  if (error) return { ok: false, error: "The count could not be loaded." };
  return { ok: true, count: toStockCount(data) };
}

/** Puts a finished count in the stock, or drops it. The database checks inventory.adjust, with the code. */
export async function decideStockCount(input: { id: string; how: "approve" | "discard" }): Promise<StockActionResult> {
  if (!UUID.test(input.id)) return { ok: false, error: "Reload the page and try again." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc("decide_stock_count", { p: { id: input.id, how: input.how } });
  if (error) return { ok: false, error: friendly(error.message) };
  refreshDivisions();
  return { ok: true };
}
