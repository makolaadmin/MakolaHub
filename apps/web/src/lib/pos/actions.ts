"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readPublicEnv } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { createEphemeralClient, getVerifiedClaims, type MakolaClaims } from "@makola/auth/server";
import {
  beginStaffSignIn,
  endPasswordSession,
  finishStaffSignIn,
  passwordSignIn,
  unlockPosSession,
} from "@makola/database/admin";
import { getStaffContext } from "@/lib/auth/staff";
import { clientIpHash, padResponse } from "@/lib/auth/request";
import { changedTotal, codeRejectedMessage } from "@/lib/checkout/checkout";
import { orderPayload, parseWeight, type CheckoutInput, type PosCartLine } from "./cart";
import { posClient, TILL_COOKIE } from "./session";
import { DETAILS, settle, TENDER_METHODS, type Tender, type TenderDetails } from "./tender";
import type { PosCustomer, PosOrder, PosOutlet, PosQuote } from "./types";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Server Actions of the register (M2.7). Each one re-reads the session and the
 * till cookie; the database checks the cashier's permissions, the till, the
 * idle lock and every price again. Nothing here trusts a price or a total from
 * the browser: the cart carries offerings, variants, options and quantities only.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Why an action failed, in the cashier's words, plus what the register should do. */
export interface PosFailure {
  readonly ok: false;
  readonly message: string;
  /** The register is locked: show the password screen. */
  readonly locked?: boolean;
  /** The till is not (or no longer) registered: show the pairing screen. */
  readonly till?: boolean;
  readonly stale?: boolean;
  /** A manager's approval was refused or has expired: ask for it again. */
  readonly approval?: boolean;
  /** The promo code or the points were refused (ADR-079): drop them, keep the order. */
  readonly saving?: boolean;
}

function failure(message: string | undefined): PosFailure {
  switch (makolaErrorCode(message)) {
    case "POS_LOCKED":
      return { ok: false, locked: true, message: "The register is locked. Enter your password to continue." };
    case "DEVICE_REVOKED":
      return { ok: false, till: true, message: "This till was disconnected by a manager." };
    case "DEVICE_UNAUTHORIZED":
      return { ok: false, till: true, message: "This device is not a registered till." };
    case "OUTLET_CLOSED":
      return { ok: false, message: "Past the last-order time. A supervisor can confirm the Kitchen agreed." };
    case "OUT_OF_STOCK":
    case "ITEM_UNAVAILABLE":
      return { ok: false, message: "Something in the order is no longer available. Check the items and try again." };
    case "FORBIDDEN":
      return { ok: false, message: "You cannot do that here." };
    case "STALE":
      return { ok: false, stale: true, message: "Already updated on another screen." };
    case "TRANSITION_NOT_ALLOWED":
      return { ok: false, stale: true, message: messageAfterCode(message) ?? "That is not possible now." };
    case "APPROVAL_REQUIRED":
      return { ok: false, message: "This needs a manager's approval." };
    case "APPROVAL_INVALID":
      return { ok: false, approval: true, message: "The manager's approval has expired or was used. Ask again." };
    case "RATE_LIMITED":
      return { ok: false, message: "Too many tries. Wait a few minutes, then try again." };
    case "MFA_REQUIRED":
      return { ok: false, message: "This approval needs an authenticator code, which the till cannot take yet." };
    case "IDEMPOTENCY_CONFLICT":
      // The first try had arrived; the cart was changed before the second.
      return { ok: false, message: "This order was already sent, before your last change. Check it in Orders first." };
    case "INVALID_INPUT":
      return { ok: false, message: messageAfterCode(message) ?? "Some details are not valid." };
    case "CODE_REJECTED":
      return { ok: false, saving: true, message: codeRejectedMessage(message ?? "") };
    default:
      reportUnexpected("pos/actions", message);
      return { ok: false, message: "Something went wrong. Nothing was saved. Try again." };
  }
}

/** "MAKOLA_X: the order has a payment" → "The order has a payment." */
function messageAfterCode(message: string | undefined): string | null {
  const text = /^MAKOLA_[A-Z_]+: (.+)$/.exec(message ?? "")?.[1];
  if (!text) return null;
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/\.?$/, ".");
}

// ── Pairing (no sign-in needed: the one-time code is the proof) ─────────────

export interface PairState {
  readonly error?: string;
}

const PAIR_ERRORS: Record<string, string> = {
  invalid: "That code is not valid. Ask for a new one.",
  locked: "Too many wrong tries. Ask for a new code.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
};

export async function pairTill(_previous: PairState, form: FormData): Promise<PairState> {
  const raw = form.get("code");
  const code = typeof raw === "string" ? raw.replace(/[\s-]/g, "").toUpperCase().slice(0, 12) : "";
  if (code.length !== 8) return { error: "Enter the 8-character code." };
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const { data, error } = await createEphemeralClient().rpc("device_pair", {
    p_code: code,
    p_platform_info: userAgent ? { user_agent: userAgent } : {},
    // A Kitchen display code is refused untouched: it still pairs the screen (R-50).
    p_expected_kind: "pos_terminal",
  });
  if (error) return { error: "Something went wrong. Try again." };
  const result = data as { ok: boolean; error?: string; token?: string; kind?: string };
  if (result.error === "wrong_kind" || (result.ok && result.kind !== "pos_terminal")) {
    return { error: "That code is for a Kitchen display, not a till." };
  }
  if (!result.ok || !result.token) return { error: PAIR_ERRORS[result.error ?? ""] ?? PAIR_ERRORS.invalid };
  (await cookies()).set(TILL_COOKIE, result.token, {
    httpOnly: true,
    secure: readPublicEnv().scheme === "https",
    sameSite: "strict",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
  redirect("/");
}

/** "Pair again" after a revocation. */
export async function forgetTill(): Promise<void> {
  (await cookies()).set(TILL_COOKIE, "", { path: "/", maxAge: 0 });
  redirect("/pair");
}

// ── Quote and order ──────────────────────────────────────────────────────────

export interface QuoteOk {
  readonly ok: true;
  readonly quote: PosQuote;
}

function cleanLines(lines: readonly PosCartLine[]): PosCartLine[] | null {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 60) return null;
  for (const l of lines) {
    if (!UUID.test(l.offeringId) || !UUID.test(l.variantId) || !UUID.test(l.divisionId)) return null;
    // A weight has up to two decimals; the database checks it against the item (ADR-035).
    const sane = l.unit
      ? parseWeight(String(l.quantity)) !== null
      : Number.isInteger(l.quantity) && l.quantity >= 1 && l.quantity <= 99;
    if (!sane) return null;
    if (!Array.isArray(l.modifierIds) || l.modifierIds.some((m: string) => !UUID.test(m))) return null;
  }
  return [...lines];
}

function cleanInput(input: CheckoutInput): CheckoutInput | null {
  if (!UUID.test(input.locationId) || (input.orderType !== "pos" && input.orderType !== "phone")) return null;
  if (input.customer?.id && !UUID.test(input.customer.id)) return null;
  const approvals = input.cutoffApprovals;
  if (
    approvals &&
    (!UUID.test(approvals.key) ||
      Object.entries(approvals.byOutlet).some(([outlet, id]) => !UUID.test(outlet) || !UUID.test(id)))
  ) {
    return null;
  }
  for (const [division, at] of Object.entries(input.pickupAt ?? {})) {
    if (!UUID.test(division) || (at !== null && Number.isNaN(Date.parse(at)))) return null;
  }
  if (input.snapCents !== undefined && !(Number.isInteger(input.snapCents) && input.snapCents >= 0)) return null;
  if (input.couponCode != null && !/^[A-Z0-9]{4,20}$/.test(input.couponCode)) return null;
  // Points need a found customer; a code and points never go together.
  if (input.useReward && (!input.customer?.id || input.couponCode)) return null;
  // An add-on takes the original order's customer: it never names one of its own.
  if (input.relatedOrderId != null && (!UUID.test(input.relatedOrderId) || input.customer || input.useReward)) {
    return null;
  }
  return input;
}

export async function quoteOrder(
  lines: PosCartLine[],
  outlets: PosOutlet[],
  input: CheckoutInput,
): Promise<QuoteOk | PosFailure> {
  const cart = cleanLines(lines);
  const checkout = cleanInput(input);
  if (!cart || !checkout) return { ok: false, message: "The order is not valid." };
  const client = await posClient();
  const { data, error } = await client.rpc("quote_cart", { p: orderPayload(cart, outlets, checkout) as never });
  if (error) return failure(error.message);
  const raw = data as Record<string, unknown>;
  const n = (v: unknown) => Number(v ?? 0);
  const savings = (raw.savings ?? {}) as {
    offers_cents?: number;
    code?: { code?: string; status?: string; amount_cents?: number } | null;
    reward?: { points?: number; amount_cents?: number } | null;
  };
  return {
    ok: true,
    quote: {
      subtotal_cents: n(raw.subtotal_cents),
      discount_cents: n(raw.discount_cents),
      offers_cents: n(savings.offers_cents),
      code: savings.code?.code
        ? {
            code: savings.code.code,
            applied: savings.code.status === "applied",
            amount_cents: n(savings.code.amount_cents),
          }
        : null,
      reward: savings.reward
        ? { points: n(savings.reward.points), amount_cents: n(savings.reward.amount_cents) }
        : null,
      tax_cents: n(raw.tax_cents),
      fee_cents: n(raw.fee_cents),
      total_cents: n(raw.total_cents),
      snap_eligible_cents: n(raw.snap_eligible_cents),
    },
  };
}

export type PlaceResult =
  | { readonly ok: true; readonly order: PosOrder }
  | (PosFailure & { readonly priceChangedTo?: number; readonly cutoff?: boolean });

/** Why an order was refused, with the new total when a price changed. */
function refusedOrder(message: string): PlaceResult {
  const code = makolaErrorCode(message);
  if (code === "PRICE_CHANGED") {
    const total = changedTotal(message);
    return {
      ok: false,
      message: "Prices changed. Tell the customer the new total before sending.",
      ...(total !== null ? { priceChangedTo: total } : {}),
    };
  }
  if (code === "OUTLET_CLOSED") return { ...failure(message), cutoff: true };
  return failure(message);
}

/**
 * Submits the order through api.place_order (the only way to create one). The
 * idempotency key is the register's, kept until the order is confirmed, so a
 * retried tap after an unknown outcome returns the same order (UI_UX §3.6).
 */
export async function placeOrder(
  lines: PosCartLine[],
  outlets: PosOutlet[],
  input: CheckoutInput,
  expectedTotalCents: number,
  idempotencyKey: string,
): Promise<PlaceResult> {
  const cart = cleanLines(lines);
  const checkout = cleanInput(input);
  if (!cart || !checkout || !UUID.test(idempotencyKey) || !Number.isInteger(expectedTotalCents)) {
    return { ok: false, message: "The order is not valid." };
  }
  const client = await posClient();
  const { data, error } = await client.rpc("place_order", {
    p: {
      ...orderPayload(cart, outlets, checkout),
      expected_total_cents: expectedTotalCents,
      idempotency_key: idempotencyKey,
    } as never,
  });
  if (error) return refusedOrder(error.message);
  const orderId = String((data as Record<string, unknown>).order_id);
  const order = await client.rpc("pos_order", { p_order_id: orderId });
  if (order.error) return failure(order.error.message);
  return { ok: true, order: order.data as unknown as PosOrder };
}

/** The tenders as the window sent them, or null when one makes no sense; the database checks again. */
function cleanTenders(tenders: readonly Tender[]): Tender[] | null {
  if (!Array.isArray(tenders) || tenders.length > 10) return null;
  const cleaned = tenders.map((t: Tender) => ({
    method: t.method,
    cents: t.cents,
    details: Object.fromEntries(
      Object.entries(DETAILS[t.method] ?? {}).flatMap(([name, longest]) => {
        const value: unknown = t.details?.[name as keyof TenderDetails];
        const text = typeof value === "string" ? value.trim().slice(0, longest) : "";
        return text ? [[name, text]] : [];
      }),
    ),
  }));
  return cleaned.every((t) => TENDER_METHODS.includes(t.method) && Number.isSafeInteger(t.cents) && t.cents > 0)
    ? cleaned
    : null;
}

/**
 * Sells at the counter (ADR-096, ADR-109): the order and all its payments are saved together or not
 * at all, so nothing leaves unpaid when a connection drops. The same key returns the same sale and
 * never takes a second payment.
 */
export async function sellOrder(
  lines: PosCartLine[],
  outlets: PosOutlet[],
  input: CheckoutInput,
  expectedTotalCents: number,
  idempotencyKey: string,
  tenders: Tender[],
): Promise<PlaceResult> {
  const cart = cleanLines(lines);
  const checkout = cleanInput(input);
  const paid = cleanTenders(tenders);
  if (
    !cart ||
    !checkout ||
    checkout.orderType !== "pos" ||
    !UUID.test(idempotencyKey) ||
    !Number.isInteger(expectedTotalCents) ||
    !paid
  ) {
    return { ok: false, message: "The sale is not valid." };
  }
  const payments = settle(expectedTotalCents, paid);
  if (!payments) return { ok: false, message: "The payments do not add up to the total." };
  const { data, error } = await (
    await posClient()
  ).rpc("sell_at_counter", {
    p_order: {
      ...orderPayload(cart, outlets, checkout),
      expected_total_cents: expectedTotalCents,
      idempotency_key: idempotencyKey,
    } as never,
    p_tenders: payments as never,
  });
  if (error) return refusedOrder(error.message);
  return { ok: true, order: data as unknown as PosOrder };
}

// ── Payment, history, voids ──────────────────────────────────────────────────

export type OrderResult = { readonly ok: true; readonly order: PosOrder } | PosFailure;

/** Takes everything still owed on an earlier order (FR-P-09), with one or more tenders (ADR-109). */
export async function recordPayment(orderId: string, amountCents: number, tenders: Tender[]): Promise<OrderResult> {
  const paid = cleanTenders(tenders);
  const payments = paid && Number.isInteger(amountCents) ? settle(amountCents, paid) : null;
  if (!UUID.test(orderId) || !payments?.length) return { ok: false, message: "The payment is not valid." };
  const client = await posClient();
  const { error } = await client.rpc("record_counter_tenders", { p_order_id: orderId, p_tenders: payments as never });
  if (error) return failure(error.message);
  return getOrder(orderId);
}

export async function getOrder(orderId: string): Promise<OrderResult> {
  if (!UUID.test(orderId)) return { ok: false, message: "No such order." };
  const { data, error } = await (await posClient()).rpc("pos_order", { p_order_id: orderId });
  if (error) return failure(error.message);
  return { ok: true, order: data as unknown as PosOrder };
}

export interface OrdersQuery {
  readonly locationId: string;
  readonly scope: "mine" | "all";
  readonly unpaid: boolean;
  readonly q: string;
}

export async function listOrders(
  query: OrdersQuery,
): Promise<{ readonly ok: true; readonly orders: PosOrder[] } | PosFailure> {
  if (!UUID.test(query.locationId)) return { ok: false, message: "No location." };
  const { data, error } = await (
    await posClient()
  ).rpc("pos_orders", {
    p: {
      location_id: query.locationId,
      scope: query.scope === "all" ? "all" : "mine",
      unpaid: Boolean(query.unpaid),
      ...(query.q.trim() ? { q: query.q.trim().slice(0, 80) } : {}),
    },
  });
  if (error) return failure(error.message);
  return { ok: true, orders: (data ?? []) as unknown as PosOrder[] };
}

export async function voidOrder(orderId: string, reason: string, approvalId?: string): Promise<OrderResult> {
  if (!UUID.test(orderId) || (approvalId !== undefined && !UUID.test(approvalId))) {
    return { ok: false, message: "No such order." };
  }
  const { data, error } = await (
    await posClient()
  ).rpc("pos_void_unpaid", {
    p_order_id: orderId,
    p_reason: String(reason ?? "").slice(0, 300),
    ...(approvalId ? { p_approval_id: approvalId } : {}),
  });
  if (error) return failure(error.message);
  return { ok: true, order: data as unknown as PosOrder };
}

// ── Manager approval (M2.8, ADR-062; SECURITY §12.6) ─────────────────────────

export interface ManagerCredentials {
  readonly username: string;
  readonly password: string;
}

export type ApprovalResult =
  { readonly ok: true; readonly byOutlet: Record<string, string>; readonly approver: string } | PosFailure;

const APPROVAL_REFUSED: Record<string, string> = {
  invalid_credentials: "That username or password is not right.",
  approver_not_authorized: "That person cannot approve this here.",
};

/**
 * A manager at the till types their username and password; the database checks them
 * without signing the manager in and returns single-use approvals valid for 2 minutes,
 * bound to the action, the target, each outlet and this cashier's session. The
 * password goes straight to the database and is never kept.
 */
async function approve(
  action: "pos.order.void_unpaid" | "pos.order.override_cutoff",
  targetType: "order" | "order_request",
  targetId: string,
  outletIds: readonly string[],
  manager: ManagerCredentials,
  reason: string | null,
): Promise<ApprovalResult> {
  const username = String(manager.username ?? "")
    .trim()
    .slice(0, 60);
  const password = String(manager.password ?? "").slice(0, 200);
  const outlets = [...new Set(outletIds)];
  if (!UUID.test(targetId) || outlets.length === 0 || outlets.length > 10 || outlets.some((o) => !UUID.test(o))) {
    return { ok: false, message: "Nothing to approve." };
  }
  if (!username || !password)
    return { ok: false, approval: true, message: "Enter the manager's username and password." };
  const client = await posClient();
  const byOutlet: Record<string, string> = {};
  let approver = "";
  for (const outlet of outlets) {
    const { data, error } = await client.rpc("create_approval", {
      p_action_key: action,
      p_target_type: targetType,
      p_target_id: targetId,
      p_division_location_id: outlet,
      p_approver_username: username,
      p_approver_password: password,
      ...(reason ? { p_reason: reason.slice(0, 300) } : {}),
    });
    if (error) {
      if (makolaErrorCode(error.message) === "FORBIDDEN") {
        return { ok: false, approval: true, message: "You cannot approve your own request." };
      }
      return { ...failure(error.message), approval: true };
    }
    const result = data as { ok: boolean; reason?: string; approval_id?: string; approver_display_name?: string };
    if (!result.ok || !result.approval_id) {
      return {
        ok: false,
        approval: true,
        message: APPROVAL_REFUSED[result.reason ?? ""] ?? "The approval was refused.",
      };
    }
    byOutlet[outlet] = result.approval_id;
    approver = result.approver_display_name ?? username;
  }
  return { ok: true, byOutlet, approver };
}

/** A cashier voids an unpaid order with a manager's approval, in one step. */
export async function voidWithApproval(
  orderId: string,
  reason: string,
  outletId: string,
  manager: ManagerCredentials,
): Promise<OrderResult> {
  const text = String(reason ?? "")
    .trim()
    .slice(0, 300);
  if (!text) return { ok: false, message: "Give a reason." };
  const approval = await approve("pos.order.void_unpaid", "order", orderId, [outletId], manager, text);
  if (!approval.ok) return approval;
  return voidOrder(orderId, text, approval.byOutlet[outletId]);
}

/** Approvals for placing this order (its idempotency key) past the cutoff at these outlets. */
export async function approveCutoff(
  idempotencyKey: string,
  outletIds: readonly string[],
  manager: ManagerCredentials,
): Promise<ApprovalResult> {
  return approve("pos.order.override_cutoff", "order_request", idempotencyKey, outletIds, manager, null);
}

export async function findCustomers(
  locationId: string,
  query: string,
): Promise<{ readonly ok: true; readonly customers: PosCustomer[] } | PosFailure> {
  if (!UUID.test(locationId)) return { ok: false, message: "No location." };
  const { data, error } = await (
    await posClient()
  ).rpc("pos_find_customers", {
    p_location_id: locationId,
    p_query: String(query ?? "").slice(0, 80),
  });
  if (error) return failure(error.message);
  return { ok: true, customers: (data ?? []) as unknown as PosCustomer[] };
}

/** A found customer's points (ADR-135: one programme); null without an account or while it is off. */
export interface PosPoints {
  readonly balance: number;
  readonly reward_points: number;
  readonly reward_value_cents: number;
}

export async function customerPoints(
  customerId: string,
): Promise<{ readonly ok: true; readonly points: PosPoints | null } | PosFailure> {
  if (!UUID.test(customerId)) return { ok: false, message: "No customer." };
  const { data, error } = await (await posClient()).rpc("customer_rewards", { p_customer_id: customerId });
  if (error) return failure(error.message);
  const program = (data as { program?: (PosPoints & { is_active: boolean }) | null } | null)?.program ?? null;
  return {
    ok: true,
    points:
      program && program.is_active
        ? {
            balance: Number(program.balance),
            reward_points: Number(program.reward_points),
            reward_value_cents: Number(program.reward_value_cents),
          }
        : null,
  };
}

// ── Idle lock (FR-P-16) ──────────────────────────────────────────────────────

/** Activity on the register, sent at most about once a minute. */
export async function touchRegister(): Promise<{ readonly ok: true } | PosFailure> {
  const { error } = await (await posClient()).rpc("pos_touch");
  return error ? failure(error.message) : { ok: true };
}

export async function lockRegister(): Promise<void> {
  await (await posClient()).rpc("pos_lock");
}

export interface UnlockState {
  readonly error?: string;
  readonly unlocked?: boolean;
}

const UNLOCK_FLOOR_MS = 900;

/**
 * Unlocks with the cashier's own password: a throwaway sign-in of the same
 * account proves it (and is ended at once), then the server lifts this session's
 * lock. The sign-in throttle applies, as at the sign-in page.
 */
export async function unlockRegister(_previous: UnlockState, form: FormData): Promise<UnlockState> {
  const context = await getStaffContext();
  if (!context || context.session.app !== "pos") redirect("/sign-in");
  const password = typeof form.get("password") === "string" ? String(form.get("password")).slice(0, 200) : "";
  const started = Date.now();
  let ok = false;
  let throttled = false;
  try {
    const claims = await getVerifiedClaims(context.client);
    const start = await beginStaffSignIn(context.session.username, await clientIpHash());
    if (!start.allowed) {
      throttled = true;
    } else if (claims && start.loginEmail && password) {
      const session = await passwordSignIn(start.loginEmail, password);
      if (session) {
        const { data: verified } = await createEphemeralClient().auth.getClaims(session.accessToken);
        const proof = (verified?.claims ?? null) as MakolaClaims | null;
        await endPasswordSession(session.accessToken);
        if (proof?.sub && proof.sub === claims.sub) {
          await unlockPosSession(claims.session_id);
          ok = true;
        }
      }
    }
    if (start.attemptId !== null) await finishStaffSignIn(start.attemptId, ok);
  } finally {
    await padResponse(started, UNLOCK_FLOOR_MS);
  }
  if (throttled) return { error: "Too many attempts. Wait 15 minutes, then try again." };
  if (!ok) return { error: "That password is not right." };
  return { unlocked: true };
}
