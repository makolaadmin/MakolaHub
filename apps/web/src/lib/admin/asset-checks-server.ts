import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { toAsset, type AssetQuery } from "./assets";
import { loadAssetList, type Loaded } from "./assets-server";
import { MAX_LABELS, toCheck, toCheckList, type Check, type CheckList, type Label } from "./asset-checks";

type Client = StaffContext["client"];

function reason(message: string): "forbidden" | "not_found" | "failed" {
  return message.includes("MAKOLA_FORBIDDEN")
    ? "forbidden"
    : message.includes("MAKOLA_NOT_FOUND")
      ? "not_found"
      : "failed";
}

/** The room checks of a location: those going on, then the latest that ended (ADR-128). */
export async function loadCheckList(client: Client, locationId: string): Promise<Loaded<CheckList>> {
  const { data, error } = await client.rpc("asset_checks", { p_location_id: locationId });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toCheckList(data as Record<string, unknown>) };
}

export async function loadCheck(client: Client, id: string): Promise<Loaded<Check>> {
  const { data, error } = await client.rpc("asset_check", { p_id: id });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toCheck(data as Record<string, unknown>) };
}

/**
 * What to print labels for: the assets named (one, from its own page), or the register as it
 * is filtered, every page of it, up to MAX_LABELS. Retired assets get no label.
 */
export async function loadLabels(
  client: Client,
  locationId: string,
  wanted: { ids: readonly string[] } | { query: AssetQuery },
): Promise<Loaded<Label[]>> {
  if ("ids" in wanted) {
    const labels: Label[] = [];
    for (const id of wanted.ids.slice(0, 50)) {
      const { data, error } = await client.rpc("asset", { p_id: id });
      if (error) return { ok: false, reason: reason(error.message) };
      const asset = toAsset(data as Record<string, unknown>);
      if (asset.status !== "retired") {
        labels.push({ id: asset.id, tag: asset.tag, name: asset.name, quantity: asset.quantity });
      }
    }
    return { ok: true, value: labels };
  }
  const query = { ...wanted.query, show: wanted.query.show === "retired" ? "all" : wanted.query.show };
  const labels: Label[] = [];
  for (let page = 1; labels.length < MAX_LABELS; page++) {
    const result = await loadAssetList(client, locationId, { ...query, page }, 200);
    if (!result.ok) return result;
    for (const row of result.value.rows) {
      if (row.status !== "retired") labels.push({ id: row.id, tag: row.tag, name: row.name, quantity: row.quantity });
    }
    if (page * 200 >= result.value.total) break;
  }
  return { ok: true, value: labels.slice(0, MAX_LABELS) };
}
