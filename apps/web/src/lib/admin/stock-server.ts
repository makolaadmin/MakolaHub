import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { toMovements, toStockLevels, type ActivityKind, type StockLevels, type StockMovement } from "./stock";

type Client = StaffContext["client"];

export type StockResult = { ok: true; levels: StockLevels } | { ok: false; reason: "forbidden" | "failed" };

/** api.stock_levels: the database checks inventory.view at the outlet (managers and the admin). */
export async function loadStockLevels(client: Client, outletId: string): Promise<StockResult> {
  const { data, error } = await client.rpc("stock_levels", { p_outlet_id: outletId });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, levels: toStockLevels(data as Record<string, unknown>) };
}

export type ActivityResult =
  { ok: true; rows: StockMovement[]; more: boolean } | { ok: false; reason: "forbidden" | "failed" };

/** api.stock_activity: receipts, adjustments, counts or sales at the outlet, newest first. */
export async function loadStockActivity(
  client: Client,
  outletId: string,
  filter: { kind?: ActivityKind; variantId?: string; before?: string },
): Promise<ActivityResult> {
  const { data, error } = await client.rpc("stock_activity", {
    p: {
      outlet_id: outletId,
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.variantId ? { variant_id: filter.variantId } : {}),
      ...(filter.before ? { before: filter.before } : {}),
    },
  });
  if (error) return { ok: false, reason: error.message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  return { ok: true, ...toMovements(data as Record<string, unknown>) };
}
