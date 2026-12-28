import { isUuid } from "./assets";

/**
 * What a room check's requests and refusals look like, for Admin's actions
 * (asset-check-actions.ts) and the stock tablet's (lib/tablet, ADR-156).
 */

export type CheckActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

/** "MAKOLA_INVALID_INPUT: this room check has ended" → "This room check has ended." */
export function checkRefusal(message: string): { ok: false; error: string } {
  if (message.includes("MAKOLA_FORBIDDEN")) return { ok: false, error: "You don't have permission to do that." };
  if (message.includes("MAKOLA_NOT_FOUND")) return { ok: false, error: "This room check is not there any more." };
  if (message.includes("MAKOLA_STALE")) return { ok: false, error: "It changed meanwhile. Try again." };
  const m = /MAKOLA_[A-Z_]+: (.+)$/.exec(message);
  if (!m) return { ok: false, error: "Something went wrong. Try again." };
  const text = m[1]!.replace(/^[a-z_]+: /, "");
  return { ok: false, error: `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}` };
}

const reload = { ok: false, error: "Reload the page and try again." } as const;

export interface RoomScan {
  checkId: string;
  scanKey: string;
  code?: string;
  assetId?: string;
}

/** What `api.scan_asset_check` takes: a label read, or a listed asset ticked by hand. */
export function scanRequest(input: RoomScan) {
  if (!isUuid(input.checkId) || !isUuid(input.scanKey)) return reload;
  return {
    ok: true as const,
    p:
      input.assetId && isUuid(input.assetId)
        ? { check_id: input.checkId, scan_key: input.scanKey, asset_id: input.assetId, by_hand: true }
        : { check_id: input.checkId, scan_key: input.scanKey, code: String(input.code ?? "").slice(0, 200) },
  };
}

export interface RoomCount {
  checkId: string;
  assetId: string;
  found: number;
}

export function countRequest(input: RoomCount) {
  if (!isUuid(input.checkId) || !isUuid(input.assetId)) return reload;
  const found = Math.trunc(Number(input.found));
  if (!Number.isFinite(found) || found < 0 || found > 99999) {
    return { ok: false, error: "Give a number from 0 to 99999." } as const;
  }
  return { ok: true as const, p: { check_id: input.checkId, asset_id: input.assetId, found } };
}

export interface RoomEnd {
  id: string;
  how: "finished" | "given_up";
}

export function endRequest(input: RoomEnd) {
  if (!isUuid(input.id) || (input.how !== "finished" && input.how !== "given_up")) return reload;
  return { ok: true as const, p: { id: input.id, how: input.how } };
}
