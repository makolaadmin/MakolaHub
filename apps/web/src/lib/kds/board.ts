import "server-only";
import { makolaErrorCode } from "@makola/domain";
import { createDeviceClient } from "@makola/auth/server";
import type { BoardResult, KdsBoard } from "./types";

export const DEVICE_COOKIE = "mk-device";

/**
 * A paired screen's board, read with its token (never written here: pages cannot
 * set cookies, so token rotation happens in the deviceBoard Server Action).
 */
export async function readDeviceBoard(
  token: string,
  known: string | null,
): Promise<{ result: BoardResult; rotateDue: boolean }> {
  const { data, error } = await createDeviceClient(token).rpc("kds_board", known ? { p_known: known } : {});
  if (error) {
    const code = makolaErrorCode(error.message);
    const kind = code === "DEVICE_REVOKED" ? "revoked" : code === "DEVICE_UNAUTHORIZED" ? "unpaired" : "error";
    return { result: { kind }, rotateDue: false };
  }
  const board = data as unknown as KdsBoard & { not_modified?: boolean; device?: { rotate_due?: boolean } };
  if (board.not_modified) return { result: { kind: "not_modified", server_now: board.server_now }, rotateDue: false };
  return { result: { kind: "board", board }, rotateDue: Boolean(board.device?.rotate_due) };
}
