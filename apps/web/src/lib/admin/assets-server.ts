import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { browserUrl } from "@makola/database";
import type { WorkspaceInstance } from "@makola/config";
import {
  toAsset,
  toAssetList,
  toHistory,
  toSetup,
  listRequest,
  maintenanceRequest,
  toMaintenanceList,
  type Asset,
  type AssetList,
  type AssetQuery,
  type AssetSetup,
  type HistoryEvent,
  type MaintenanceList,
  type MaintenanceQuery,
} from "./assets";

type Client = StaffContext["client"];
export type Loaded<T> = { ok: true; value: T } | { ok: false; reason: "forbidden" | "not_found" | "failed" };

/** The bucket of asset photos and papers (private: read through short signed links). */
export const ASSET_BUCKET = "asset-files";
/** How long a signed link to a photo or a paper works. */
const LINK_SECONDS = 60 * 10;

function reason(message: string): "forbidden" | "not_found" | "failed" {
  return message.includes("MAKOLA_FORBIDDEN")
    ? "forbidden"
    : message.includes("MAKOLA_NOT_FOUND")
      ? "not_found"
      : "failed";
}

/**
 * The location an Assets page is about: the one named in the address when the person
 * works there, else the first of their Assets workspace (one location for now).
 */
export function assetLocation(instances: readonly WorkspaceInstance[], wanted?: string | null): string | null {
  const ids = [...new Set(instances.map((i) => i.location_id).filter((id): id is string => Boolean(id)))];
  return (wanted && ids.includes(wanted) ? wanted : ids[0]) ?? null;
}

export async function loadAssetSetup(client: Client, locationId: string): Promise<Loaded<AssetSetup>> {
  const { data, error } = await client.rpc("asset_setup", { p_location_id: locationId });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toSetup(data as Record<string, unknown>) };
}

export async function loadAssetList(
  client: Client,
  locationId: string,
  query: AssetQuery,
  size = 50,
): Promise<Loaded<AssetList>> {
  const { data, error } = await client.rpc("asset_list", { p: listRequest(locationId, query, size) });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toAssetList(data as Record<string, unknown>) };
}

export async function loadAsset(client: Client, id: string): Promise<Loaded<Asset>> {
  const { data, error } = await client.rpc("asset", { p_id: id });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toAsset(data as Record<string, unknown>) };
}

export async function loadAssetHistory(client: Client, id: string): Promise<Loaded<HistoryEvent[]>> {
  const { data, error } = await client.rpc("asset_history", { p_id: id });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toHistory(data) };
}

export async function loadMaintenanceList(
  client: Client,
  locationId: string,
  query: MaintenanceQuery,
): Promise<Loaded<MaintenanceList>> {
  const { data, error } = await client.rpc("maintenance_list", { p: maintenanceRequest(locationId, query) });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toMaintenanceList(data as Record<string, unknown>, query.show) };
}

/**
 * Short signed links for paths the person may open. Storage's own read policy decides
 * (receipts only with assets.costs); a path it refuses gets no link.
 */
export async function signedLinks(client: Client, paths: readonly string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await client.storage.from(ASSET_BUCKET).createSignedUrls(unique, LINK_SECONDS);
  return Object.fromEntries(
    (data ?? []).flatMap((d) =>
      d.signedUrl && d.path && !d.error ? [[d.path, browserUrl(d.signedUrl)] as const] : [],
    ),
  );
}
