import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { WorkspaceInstance } from "@makola/config";
import { divisionOutlets } from "./reports-server";
import { NO_COUNTS, toStockCounts, type StockCounts } from "./stock-counts";
import {
  toMovements,
  toStockLevels,
  type ActivityKind,
  type MovementPage,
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

/** Counts from the stock tablet at the outlets the person sees; none when they cannot be read. */
export async function loadStockCounts(client: Client): Promise<StockCounts> {
  const { data, error } = await client.rpc("stock_counts");
  return error ? NO_COUNTS : toStockCounts(data);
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

/** The changes at several outlets as one list, a page at a time, with how many there are (ADR-093). */
export async function loadStockHistory(
  client: Client,
  outlets: readonly StockOutlet[],
  filter: { kind?: ActivityKind; page: number },
): Promise<({ ok: true } & MovementPage) | { ok: false }> {
  // Someone who sees no outlet's stock has no changes to read.
  if (!outlets.length) return { ok: true, rows: [], total: 0 };
  const { data, error } = await client.rpc("stock_activity", {
    p: {
      outlet_ids: outlets.map((o) => o.id),
      page: filter.page,
      ...(filter.kind ? { kind: filter.kind } : {}),
    },
  });
  if (error) return { ok: false };
  const raw = data as { rows?: { outlet_id?: string }[]; total?: number };
  const divisionOf = new Map(outlets.map((o) => [o.id, o.division]));
  const { rows } = toMovements(raw as Record<string, unknown>);
  return {
    ok: true,
    total: Number(raw.total ?? 0),
    rows: rows.map((row, i) => ({
      ...row,
      division: divisionOf.get(String(raw.rows?.[i]?.outlet_id)) ?? outlets[0]!.division,
    })),
  };
}
