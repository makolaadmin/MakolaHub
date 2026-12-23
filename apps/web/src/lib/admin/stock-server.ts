import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { WorkspaceInstance } from "@makola/config";
import { divisionOutlets } from "./reports-server";
import {
  mergeMovements,
  toMovements,
  toStockLevels,
  type ActivityKind,
  type OutletMovement,
  type StockLevels,
  type StockMovement,
  type StockOutlet,
} from "./stock";

type Client = StaffContext["client"];

/** The outlets whose stock the person may see, one per division (ADR-093). */
export async function stockOutlets(
  client: Client,
  instances: readonly WorkspaceInstance[],
): Promise<(StockOutlet & { timeZone: string })[]> {
  const outlets = await divisionOutlets(client, instances, "inventory.view");
  return outlets.map(({ id, timeZone, division }) => ({ id, timeZone, division }));
}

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

/** The changes at several outlets as one list, a page at a time (ADR-093). */
export async function loadStockHistory(
  client: Client,
  outlets: readonly StockOutlet[],
  filter: { kind?: ActivityKind; before?: string },
): Promise<{ ok: true; rows: OutletMovement[]; more: boolean } | { ok: false }> {
  const pages = await Promise.all(
    outlets.map(async ({ id, division }) => ({ division, result: await loadStockActivity(client, id, filter) })),
  );
  const read = pages.flatMap(({ division, result }) => (result.ok ? [{ ...result, division }] : []));
  return read.length === pages.length ? { ok: true, ...mergeMovements(read) } : { ok: false };
}
