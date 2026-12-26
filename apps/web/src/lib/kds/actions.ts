"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readPublicEnv } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { createDeviceClient, createEphemeralClient } from "@makola/auth/server";
import { DEVICE_COOKIE, readDeviceBoard } from "./board";
import type { BoardResult, MoveResult } from "./types";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Kitchen Display System (M2.6; ADR-027, ADR-028). A paired screen holds its
 * device token in the HttpOnly `mk-device` cookie, scoped to /kds; the browser
 * never sees the token, and only these Server Actions send it to the database.
 * Admin configures screens but never shows the board (ADR-059). A screen cannot
 * create, edit or cancel an order: the only writes are status moves (ADR-028) and, on a
 * packing display, ticks on the lines picked (ADR-095), which never change the order.
 */

const MOVES = new Set(["accepted", "preparing", "ready", "completed"]);

async function setDeviceCookie(token: string) {
  (await cookies()).set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: readPublicEnv().scheme === "https",
    sameSite: "strict",
    path: "/kds",
    maxAge: 400 * 24 * 60 * 60,
  });
}

async function clearDeviceCookie() {
  (await cookies()).set(DEVICE_COOKIE, "", { path: "/kds", maxAge: 0 });
}

// ── Pairing ──────────────────────────────────────────────────────────────────

export interface PairState {
  readonly error?: string;
}

const PAIR_ERRORS: Record<string, string> = {
  invalid: "That code is not valid. Ask for a new one.",
  locked: "Too many wrong tries. Ask for a new code.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
};

export async function pairScreen(_previous: PairState, form: FormData): Promise<PairState> {
  const raw = form.get("code");
  const code = typeof raw === "string" ? raw.replace(/[\s-]/g, "").toUpperCase().slice(0, 12) : "";
  if (code.length !== 8) return { error: "Enter the 8-character code." };
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const { data, error } = await createEphemeralClient().rpc("device_pair", {
    p_code: code,
    p_platform_info: userAgent ? { user_agent: userAgent } : {},
    // A till code is refused untouched: it still pairs the till on pos. (R-50).
    p_expected_kind: "kds_display",
  });
  if (error) return { error: "Something went wrong. Try again." };
  const result = data as { ok: boolean; error?: string; token?: string; kind?: string };
  if (result.error === "wrong_kind" || (result.ok && result.kind !== "kds_display")) {
    return { error: "That code is for a till, not a display." };
  }
  if (!result.ok || !result.token) return { error: PAIR_ERRORS[result.error ?? ""] ?? PAIR_ERRORS.invalid };
  await setDeviceCookie(result.token);
  redirect("/kds");
}

/** "Pair again" after a revocation, or to move the screen to another device record. */
export async function forgetScreen(): Promise<void> {
  await clearDeviceCookie();
  redirect("/kds/pair");
}

// ── Paired display ───────────────────────────────────────────────────────────

function moveError(message: string): MoveResult {
  switch (makolaErrorCode(message)) {
    case "STALE":
      return { ok: false, stale: true, error: "Already updated by another screen." };
    case "DEVICE_REVOKED":
    case "DEVICE_UNAUTHORIZED":
      return { ok: false, revoked: true, error: "This screen is no longer paired." };
    case "PAYMENT_REQUIRED":
      return { ok: false, error: "Unpaid: take the payment at the counter before handing it over." };
    case "UNDO_WINDOW_PASSED":
      return { ok: false, error: "Ready for more than 5 minutes; it can no longer be undone." };
    case "TRANSITION_NOT_ALLOWED":
      return { ok: false, stale: true, error: "That step is not possible now." };
    case "FORBIDDEN":
      return { ok: false, error: "This screen cannot do that." };
    case "NOT_FOUND":
      return { ok: false, stale: true, error: "That item is no longer on this order." };
    default:
      reportUnexpected("kds/actions", message);
      return { ok: false, error: "Something went wrong. Try again." };
  }
}

export async function deviceBoard(known: string | null): Promise<BoardResult> {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token) return { kind: "unpaired" };
  const { result, rotateDue } = await readDeviceBoard(token, known);
  if (!rotateDue) return result;
  // Token rotation (LOCAL_HARDWARE §5.4): the old token stays valid for 24 hours.
  const rotated = await createDeviceClient(token).rpc("device_rotate_token");
  const next = (rotated.data as { token?: string } | null)?.token;
  if (!next) return result;
  await setDeviceCookie(next);
  // The rotation moved the signal topic: hand the screen the new one.
  return (await readDeviceBoard(next, null)).result;
}

export async function deviceMove(groupId: string, to: string, version: number): Promise<MoveResult> {
  if (!MOVES.has(to) || !Number.isInteger(version)) return { ok: false, error: "That step is not possible." };
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token) return { ok: false, revoked: true, error: "This screen is no longer paired." };
  const { error } = await createDeviceClient(token).rpc("kds_transition", {
    p_group_id: groupId,
    p_to: to as "accepted",
    p_expected_version: version,
  });
  return error ? moveError(error.message) : { ok: true };
}

async function deviceToken(): Promise<string | null> {
  return (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
}

/** "Start packing" (ADR-095): a new part is accepted and started in one step. */
export async function deviceStart(groupId: string, version: number): Promise<MoveResult> {
  if (typeof groupId !== "string" || !Number.isInteger(version))
    return { ok: false, error: "That step is not possible." };
  const token = await deviceToken();
  if (!token) return { ok: false, revoked: true, error: "This screen is no longer paired." };
  const { error } = await createDeviceClient(token).rpc("kds_start", {
    p_group_id: groupId,
    p_expected_version: version,
  });
  return error ? moveError(error.message) : { ok: true };
}

/** Ticks or unticks one line as picked (ADR-095). Progress only: the order does not change. */
export async function devicePick(itemId: string, picked: boolean): Promise<MoveResult> {
  if (typeof itemId !== "string" || typeof picked !== "boolean") return { ok: false, error: "That is not possible." };
  const token = await deviceToken();
  if (!token) return { ok: false, revoked: true, error: "This screen is no longer paired." };
  const { error } = await createDeviceClient(token).rpc("kds_pick", { p_item_id: itemId, p_picked: picked });
  if (!error) return { ok: true };
  return makolaErrorCode(error.message) === "TRANSITION_NOT_ALLOWED"
    ? { ok: false, stale: true, error: "Start packing first." }
    : moveError(error.message);
}
