"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { isUuid } from "./assets";
import { toCheck, toScan, type Check, type ScanResult } from "./asset-checks";

/**
 * Room checks (ADR-108 A3, ADR-128). The database checks every permission (assets.check to
 * take part, assets.move to move in, assets.view to look) and every value; these only shape
 * the request and turn a refusal into one sentence.
 */

export type CheckActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

async function client() {
  const { context } = await requireWorkspace("admin.assets");
  return context.client;
}

/** "MAKOLA_INVALID_INPUT: this room check has ended" → "This room check has ended." */
function refusal(message: string): { ok: false; error: string } {
  if (message.includes("MAKOLA_FORBIDDEN")) return { ok: false, error: "You don't have permission to do that." };
  if (message.includes("MAKOLA_NOT_FOUND")) return { ok: false, error: "This room check is not there any more." };
  if (message.includes("MAKOLA_STALE")) return { ok: false, error: "It changed meanwhile. Try again." };
  const m = /MAKOLA_[A-Z_]+: (.+)$/.exec(message);
  if (!m) return { ok: false, error: "Something went wrong. Try again." };
  const text = m[1]!.replace(/^[a-z_]+: /, "");
  return { ok: false, error: `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}` };
}

export async function startRoomCheck(placeId: string): Promise<CheckActionResult<{ id: string }>> {
  if (!isUuid(placeId)) return { ok: false, error: "Choose a place." };
  const { data, error } = await (await client()).rpc("start_asset_check", { p_place_id: placeId });
  if (error) return refusal(error.message);
  return { ok: true, value: { id: String((data as { id: string }).id) } };
}

export async function readRoomCheck(id: string): Promise<CheckActionResult<Check>> {
  if (!isUuid(id)) return { ok: false, error: "This room check is not there any more." };
  const { data, error } = await (await client()).rpc("asset_check", { p_id: id });
  if (error) return refusal(error.message);
  return { ok: true, value: toCheck(data as Record<string, unknown>) };
}

/**
 * One scan, or a listed asset ticked by hand. `scanKey` is made in the browser and sent again
 * unchanged after a lost connection: the database then returns the first answer.
 */
export async function scanRoomCheck(input: {
  checkId: string;
  scanKey: string;
  code?: string;
  assetId?: string;
}): Promise<CheckActionResult<ScanResult>> {
  if (!isUuid(input.checkId) || !isUuid(input.scanKey)) return { ok: false, error: "Reload the page and try again." };
  const p =
    input.assetId && isUuid(input.assetId)
      ? { check_id: input.checkId, scan_key: input.scanKey, asset_id: input.assetId, by_hand: true }
      : { check_id: input.checkId, scan_key: input.scanKey, code: String(input.code ?? "").slice(0, 200) };
  const { data, error } = await (await client()).rpc("scan_asset_check", { p });
  if (error) return refusal(error.message);
  return { ok: true, value: toScan(data as Record<string, unknown>) };
}

export async function countRoomCheck(input: {
  checkId: string;
  assetId: string;
  found: number;
}): Promise<CheckActionResult> {
  if (!isUuid(input.checkId) || !isUuid(input.assetId)) return { ok: false, error: "Reload the page and try again." };
  const found = Math.trunc(Number(input.found));
  if (!Number.isFinite(found) || found < 0 || found > 99999)
    return { ok: false, error: "Give a number from 0 to 99999." };
  const { error } = await (
    await client()
  ).rpc("count_asset_check", {
    p: { check_id: input.checkId, asset_id: input.assetId, found },
  });
  if (error) return refusal(error.message);
  return { ok: true, value: undefined };
}

export async function moveIntoRoomCheck(input: {
  checkId: string;
  assetId: string;
  version: number;
}): Promise<CheckActionResult> {
  if (!isUuid(input.checkId) || !isUuid(input.assetId)) return { ok: false, error: "Reload the page and try again." };
  const { error } = await (
    await client()
  ).rpc("move_into_asset_check", {
    p: { check_id: input.checkId, asset_id: input.assetId, version: Math.trunc(Number(input.version)) },
  });
  if (error) return refusal(error.message);
  return { ok: true, value: undefined };
}

export async function endRoomCheck(input: { id: string; how: "finished" | "given_up" }): Promise<CheckActionResult> {
  if (!isUuid(input.id) || (input.how !== "finished" && input.how !== "given_up")) {
    return { ok: false, error: "Reload the page and try again." };
  }
  const { error } = await (await client()).rpc("end_asset_check", { p: { id: input.id, how: input.how } });
  if (error) return refusal(error.message);
  return { ok: true, value: undefined };
}
