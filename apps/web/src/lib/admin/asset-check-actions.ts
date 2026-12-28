"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { isUuid } from "./assets";
import {
  checkRefusal,
  countRequest,
  endRequest,
  scanRequest,
  type CheckActionResult,
  type RoomCount,
  type RoomEnd,
  type RoomScan,
} from "./asset-check-request";
import { toCheck, toScan, type Check, type ScanResult } from "./asset-checks";

/**
 * Room checks (ADR-108 A3, ADR-128). The database checks every permission (assets.check to
 * take part, assets.move to move in, assets.view to look) and every value; these only shape
 * the request and turn a refusal into one sentence.
 */

async function client() {
  const { context } = await requireWorkspace("admin.assets");
  return context.client;
}

export async function startRoomCheck(placeId: string): Promise<CheckActionResult<{ id: string }>> {
  if (!isUuid(placeId)) return { ok: false, error: "Choose a place." };
  const { data, error } = await (await client()).rpc("start_asset_check", { p_place_id: placeId });
  if (error) return checkRefusal(error.message);
  return { ok: true, value: { id: String((data as { id: string }).id) } };
}

export async function readRoomCheck(id: string): Promise<CheckActionResult<Check>> {
  if (!isUuid(id)) return { ok: false, error: "This room check is not there any more." };
  const { data, error } = await (await client()).rpc("asset_check", { p_id: id });
  if (error) return checkRefusal(error.message);
  return { ok: true, value: toCheck(data as Record<string, unknown>) };
}

/**
 * One scan, or a listed asset ticked by hand. `scanKey` is made in the browser and sent again
 * unchanged after a lost connection: the database then returns the first answer.
 */
export async function scanRoomCheck(input: RoomScan): Promise<CheckActionResult<ScanResult>> {
  const request = scanRequest(input);
  if (!request.ok) return request;
  const { data, error } = await (await client()).rpc("scan_asset_check", { p: request.p });
  if (error) return checkRefusal(error.message);
  return { ok: true, value: toScan(data as Record<string, unknown>) };
}

export async function countRoomCheck(input: RoomCount): Promise<CheckActionResult> {
  const request = countRequest(input);
  if (!request.ok) return request;
  const { error } = await (await client()).rpc("count_asset_check", { p: request.p });
  if (error) return checkRefusal(error.message);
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
  if (error) return checkRefusal(error.message);
  return { ok: true, value: undefined };
}

export async function endRoomCheck(input: RoomEnd): Promise<CheckActionResult> {
  const request = endRequest(input);
  if (!request.ok) return request;
  const { error } = await (await client()).rpc("end_asset_check", { p: request.p });
  if (error) return checkRefusal(error.message);
  return { ok: true, value: undefined };
}
