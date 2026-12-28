"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { makolaErrorCode } from "@makola/domain";
import { createEphemeralClient, isStaffClaims, type MakolaClaims } from "@makola/auth/server";
import {
  beginStaffSignIn,
  endPasswordSession,
  finishStaffSignIn,
  passwordSignIn,
  setTabletPin,
  storeInvoicePage,
} from "@makola/database/admin";
import { processPaper } from "@/lib/admin/asset-files";
import {
  checkRefusal,
  countRequest,
  endRequest,
  scanRequest,
  type RoomCount,
  type RoomEnd,
  type RoomScan,
} from "@/lib/admin/asset-check-request";
import { toCheck, toScan, type Check, type ScanResult } from "@/lib/admin/asset-checks";
import {
  deliveryRequest,
  isId,
  refusal,
  reload,
  type DeliveryActionResult,
  type NewDelivery,
} from "@/lib/admin/delivery-request";
import { refreshDivisions } from "@/lib/admin/division-server";
import { ImageRejected } from "@/lib/admin/image";
import type { StockItem } from "@/lib/admin/stock";
import { clientIpHash, padResponse } from "@/lib/auth/request";
import {
  clearTabletCookies,
  PERSON_COOKIE,
  readTablet,
  setPersonCookie,
  setTabletCookie,
  tabletClient,
} from "./session";
import {
  pinRefusal,
  toCountItems,
  toCountProgress,
  toReceiving,
  toTabletHome,
  type CountProgress,
  type Receiving,
  type TabletHome,
  type TabletState,
} from "./tablet";

/**
 * Server Actions of the stock tablet (ADR-156). Each sends the tablet's own token and the session
 * of the person at it; the database checks both, and what that person may do, on every call. All
 * of them go through api.tablet_call, whose short list is everything a tablet can do.
 */

/** `locked`: ask for the PIN again. `gone`: this tablet was disconnected. */
export type TabletFailure = { ok: false; error: string; locked?: true; gone?: true };
export type TabletReply<T> = { ok: true; value: T } | TabletFailure;

async function call(name: string, p: Record<string, unknown> = {}): Promise<{ data: unknown } | { message: string }> {
  const client = await tabletClient();
  if (!client) return { message: "MAKOLA_DEVICE_UNAUTHORIZED: not paired" };
  const { data, error } = await client.rpc("tablet_call", { p_call: name, p: p as never });
  return error ? { message: error.message } : { data };
}

/** The refusals every task shares; null for the task's own. */
function stopped(message: string): TabletFailure | null {
  switch (makolaErrorCode(message)) {
    case "TABLET_LOCKED":
      return { ok: false, locked: true, error: "The tablet was locked. Try again." };
    case "DEVICE_REVOKED":
    case "DEVICE_UNAUTHORIZED":
      return { ok: false, gone: true, error: "This tablet was disconnected." };
    default:
      return null;
  }
}

async function ask<T>(
  name: string,
  p: Record<string, unknown>,
  shape: (data: unknown) => T,
  refuse: (message: string) => { error?: string } = refusal,
): Promise<TabletReply<T>> {
  const answer = await call(name, p);
  if ("data" in answer) return { ok: true, value: shape(answer.data) };
  return (
    stopped(answer.message) ?? { ok: false, error: refuse(answer.message).error ?? "Something went wrong. Try again." }
  );
}

const nothing = () => undefined;

// ── The tablet ───────────────────────────────────────────────────────────────

export interface PairState {
  readonly error?: string;
}

const PAIR_ERRORS: Record<string, string> = {
  invalid: "That code is not valid. Ask for a new one.",
  locked: "Too many wrong tries. Ask for a new code.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  wrong_kind: "That code is for a till or a display, not a stock tablet.",
};

export async function pairTablet(_previous: PairState, form: FormData): Promise<PairState> {
  const raw = form.get("code");
  const code = typeof raw === "string" ? raw.replace(/[\s-]/g, "").toUpperCase().slice(0, 12) : "";
  if (code.length !== 8) return { error: "Enter the 8-character code." };
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const { data, error } = await createEphemeralClient().rpc("device_pair", {
    p_code: code,
    p_platform_info: userAgent ? { user_agent: userAgent } : {},
    p_expected_kind: "stock_tablet",
  });
  if (error) return { error: "Something went wrong. Try again." };
  const result = data as { ok: boolean; error?: string; token?: string };
  if (!result.ok || !result.token) return { error: PAIR_ERRORS[result.error ?? ""] ?? PAIR_ERRORS.invalid };
  await clearTabletCookies([PERSON_COOKIE]);
  await setTabletCookie(result.token);
  redirect("/tablet");
}

/** "Pair again", after the tablet was disconnected in Admin. */
export async function forgetTablet(): Promise<void> {
  await clearTabletCookies();
  redirect("/tablet/pair");
}

/** Who may use the tablet, read again when it locks. Takes a new token when it is time for one. */
export async function tabletState(): Promise<TabletReply<TabletState>> {
  const read = await readTablet();
  if (read.kind === "error") return { ok: false, error: "Something went wrong. Try again." };
  if (read.kind !== "ready") return { ok: false, gone: true, error: "This tablet was disconnected." };
  if (read.rotateDue) {
    const rotated = await (await tabletClient())?.rpc("device_rotate_token");
    const next = (rotated?.data as { token?: string } | null | undefined)?.token;
    if (next) await setTabletCookie(next);
  }
  return { ok: true, value: read.state };
}

// ── The person at it ─────────────────────────────────────────────────────────

export type PinReply = { ok: true } | { ok: false; error: string; newPin?: boolean; gone?: true };

export async function enterPin(staffId: string, pin: string): Promise<PinReply> {
  if (!isId(staffId) || !/^\d{4}$/.test(pin)) return { ok: false, error: "Enter your 4 digits." };
  const client = await tabletClient();
  if (!client) return { ok: false, gone: true, error: "This tablet was disconnected." };
  const { data, error } = await client.rpc("tablet_unlock", { p: { staff_id: staffId, pin } });
  if (error) {
    const stop = stopped(error.message);
    return { ok: false, error: stop?.error ?? "Something went wrong. Try again.", ...(stop?.gone && { gone: true }) };
  }
  const answer = data as { ok: boolean; error?: string; secret?: string };
  if (!answer.ok || !answer.secret) return { ok: false, ...pinRefusal(answer.error) };
  await setPersonCookie(answer.secret);
  return { ok: true };
}

/** As long as the till's unlock takes, right or wrong. */
const PASSWORD_FLOOR_MS = 700;

export type NewPinReply = { ok: true } | { ok: false; error: string; field?: "password" | "pin" };

/**
 * A first PIN, or a new one in place of a forgotten one: the person's password proves who they
 * are, once. The sign-in is thrown away at once, so no staff session ever starts on the tablet.
 */
export async function choosePin(input: { staffId: string; password: string; pin: string }): Promise<NewPinReply> {
  const password = typeof input.password === "string" ? input.password.slice(0, 200) : "";
  if (!isId(input.staffId) || !password) return { ok: false, field: "password", error: "Enter your password." };
  if (!/^\d{4}$/.test(input.pin)) return { ok: false, field: "pin", error: "A PIN has 4 digits." };
  const read = await readTablet();
  if (read.kind !== "ready") return { ok: false, error: "This tablet was disconnected. Reload the page." };
  const people = (read.raw as { people?: Array<{ id: string; username: string }> }).people ?? [];
  const username = people.find((p) => p.id === input.staffId)?.username;
  if (!username) return { ok: false, error: "You can't use this tablet now." };

  const started = Date.now();
  let account: string | null = null;
  let throttled = false;
  try {
    const start = await beginStaffSignIn(username, await clientIpHash());
    if (!start.allowed) throttled = true;
    else if (start.loginEmail) {
      const session = await passwordSignIn(start.loginEmail, password);
      if (session) {
        const { data } = await createEphemeralClient().auth.getClaims(session.accessToken);
        const claims = (data?.claims ?? null) as MakolaClaims | null;
        await endPasswordSession(session.accessToken);
        if (claims?.sub && isStaffClaims(claims)) account = claims.sub;
      }
    }
    if (start.attemptId !== null) await finishStaffSignIn(start.attemptId, account !== null);
  } finally {
    await padResponse(started, PASSWORD_FLOOR_MS);
  }
  if (throttled) return { ok: false, field: "password", error: "Too many attempts. Wait 15 minutes, then try again." };
  if (!account) return { ok: false, field: "password", error: "That password is not right." };
  const refused = await setTabletPin(account, input.pin);
  if (refused) return { ok: false, field: "pin", error: refusal(refused).error ?? "Choose another PIN." };
  const entered = await enterPin(input.staffId, input.pin);
  return entered.ok ? { ok: true } : { ok: false, error: entered.error };
}

export async function lockTablet(): Promise<void> {
  await (await tabletClient())?.rpc("tablet_lock");
  await clearTabletCookies([PERSON_COOKIE]);
}

/** Someone is still working on a long form: the tablet stays open. */
export async function stayOpen(): Promise<TabletReply<undefined>> {
  return ask("stay", {}, nothing);
}

export async function readHome(): Promise<TabletReply<TabletHome>> {
  return ask("home", {}, toTabletHome);
}

// ── Deliveries ───────────────────────────────────────────────────────────────

export async function readReceiving(): Promise<TabletReply<Receiving>> {
  return ask("receiving", {}, toReceiving);
}

/** One page of an invoice. Asked for the person first; then stored by the server, as a tablet has no account. */
export async function uploadTabletPage(form: FormData): Promise<{ ok: true; path: string } | TabletFailure> {
  const outletId = form.get("outletId");
  const file = form.get("file");
  if (!isId(outletId) || !(file instanceof File)) return reload;
  const may = await ask("may_receive", { outlet_id: outletId }, (data) => data === true);
  if (!may.ok) return may;
  if (!may.value) return { ok: false, error: "You don't have permission to do this here." };
  let page;
  try {
    page = await processPaper(file);
  } catch (error) {
    return { ok: false, error: error instanceof ImageRejected ? error.message : "The invoice could not be read." };
  }
  const path = `deliveries/${outletId}/${randomUUID()}.${page.extension}`;
  const stored = await storeInvoicePage(path, page.data, page.contentType);
  return stored ? { ok: true, path } : { ok: false, error: "The invoice could not be saved. Try again." };
}

export async function receiveOnTablet(
  input: NewDelivery,
): Promise<DeliveryActionResult & { locked?: true; gone?: true }> {
  const p = deliveryRequest(input);
  if (!p) return reload;
  const answer = await call("receive", p);
  if ("message" in answer) return stopped(answer.message) ?? refusal(answer.message);
  // A sold-out item comes back on the menu, the Store and the till.
  refreshDivisions();
  return { ok: true };
}

// ── Counts ───────────────────────────────────────────────────────────────────

/** Starts a count at an outlet, or joins the one going on there. */
export async function startCount(
  outletId: string,
): Promise<TabletReply<{ progress: CountProgress; items: StockItem[] }>> {
  if (!isId(outletId)) return reload;
  return ask("start_count", { outlet_id: outletId }, (data) => ({
    progress: toCountProgress(data),
    items: toCountItems(data),
  }));
}

export async function readCount(id: string): Promise<TabletReply<CountProgress>> {
  if (!isId(id)) return reload;
  return ask("count", { id }, toCountProgress);
}

/** How many of an item there are; null takes it out of the count again. */
export async function countItem(input: {
  countId: string;
  variantId: string;
  counted: number | null;
}): Promise<TabletReply<CountProgress>> {
  if (!isId(input.countId) || !isId(input.variantId)) return reload;
  const counted = input.counted === null ? null : Number(input.counted);
  return ask("count_item", { count_id: input.countId, variant_id: input.variantId, counted }, toCountProgress);
}

export async function endCount(input: RoomEnd): Promise<TabletReply<CountProgress>> {
  if (!isId(input.id) || (input.how !== "finished" && input.how !== "given_up")) return reload;
  const ended = await ask("end_count", { id: input.id, how: input.how }, toCountProgress);
  if (ended.ok && ended.value.state === "applied") refreshDivisions();
  return ended;
}

// ── Room checks ──────────────────────────────────────────────────────────────

/** Starts a room's check, or joins the one going on there. */
export async function startTabletRoom(placeId: string): Promise<TabletReply<Check>> {
  if (!isId(placeId)) return reload;
  const started = await ask(
    "start_room_check",
    { place_id: placeId },
    (d) => String((d as { id: string }).id),
    checkRefusal,
  );
  return started.ok ? readTabletRoom(started.value) : started;
}

export async function readTabletRoom(id: string): Promise<TabletReply<Check>> {
  if (!isId(id)) return reload;
  return ask("room_check", { id }, (d) => toCheck(d as Record<string, unknown>), checkRefusal);
}

export async function scanTabletRoom(input: RoomScan): Promise<TabletReply<ScanResult>> {
  const request = scanRequest(input);
  if (!request.ok) return request;
  return ask("scan_room_check", request.p, (d) => toScan(d as Record<string, unknown>), checkRefusal);
}

export async function countTabletRoom(input: RoomCount): Promise<TabletReply<undefined>> {
  const request = countRequest(input);
  if (!request.ok) return request;
  return ask("count_room_check", request.p, nothing, checkRefusal);
}

export async function endTabletRoom(input: RoomEnd): Promise<TabletReply<undefined>> {
  const request = endRequest(input);
  if (!request.ok) return request;
  return ask("end_room_check", request.p, nothing, checkRefusal);
}
