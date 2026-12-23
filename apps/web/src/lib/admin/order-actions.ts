"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { normalizePhone } from "@/lib/checkout/contact";
import { runPaymentSweep } from "@/lib/payments/stripe";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import type { GroupStatus } from "./orders";

/**
 * Order actions, for the Kitchen and the Store (M2.5, M5.1, FR-S-03, FR-S-07, FR-S-08). Each one sends the
 * version the page showed; the database refuses a stale one, checks the caller's
 * permission at the group's outlet, and records the event. The page shows
 * "Already updated" and refreshes when someone else got there first.
 */

export interface ActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly stale?: boolean;
}

function friendly(message: string): ActionResult {
  switch (makolaErrorCode(message)) {
    case "STALE":
      return { ok: false, stale: true, error: "Already updated. The order has been refreshed." };
    case "FORBIDDEN":
      return message.includes("MFA") || message.includes("after_accept")
        ? { ok: false, error: "Cancelling an accepted order needs a manager." }
        : { ok: false, error: "You don't have permission to do that." };
    case "MFA_REQUIRED":
      return { ok: false, error: "This needs two-step verification. Sign in again with your code." };
    case "TRANSITION_NOT_ALLOWED":
      return { ok: false, error: message.split(": ").slice(1).join(": ") || "That step is not possible now." };
    case "PAYMENT_REQUIRED":
      return { ok: false, error: "Record the payment before handing the order over." };
    case "UNDO_WINDOW_PASSED":
      return { ok: false, error: "It has been ready for more than 5 minutes; it can no longer be undone." };
    case "OUTLET_CLOSED":
      return { ok: false, error: "We are closed at that time." };
    case "INVALID_INPUT":
      return { ok: false, error: message.split(": ").slice(1).join(": ") || "Check the details." };
    case "STEP_UP_REQUIRED":
      return { ok: false, error: "Enter a current code from your authenticator app." };
    default:
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function call(fn: string, args: Record<string, unknown>): Promise<ActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc(fn as never, args as never);
  revalidatePath("/admin", "layout");
  return error ? friendly(error.message) : { ok: true };
}

const MOVES: ReadonlySet<GroupStatus> = new Set(["accepted", "preparing", "ready", "completed", "cancelled"]);

/** Accept, start, ready, picked up, undo ready (→ preparing), or cancel with a reason. */
export async function moveGroup(groupId: string, to: GroupStatus, version: number, reason?: string) {
  if (!MOVES.has(to) || !Number.isInteger(version)) return { ok: false, error: "That step is not possible." };
  const trimmed = reason?.trim().slice(0, 300) || null;
  if (to === "cancelled" && !trimmed) return { ok: false, error: "Give a reason for cancelling." };
  return call("transition_fulfillment", {
    p_group_id: groupId,
    p_to: to,
    p_expected_version: version,
    p_reason: trimmed,
  });
}

/** "Start now" for a scheduled group. */
export async function startGroupNow(groupId: string, version: number) {
  return call("release_group_now", { p_group_id: groupId, p_expected_version: version });
}

/** Change the pickup time (ISO instant) and/or the contact phone before Ready. */
export async function changePickup(groupId: string, version: number, pickupAt: string | null, phone: string | null) {
  const when = pickupAt ? new Date(pickupAt) : null;
  if (when && Number.isNaN(when.getTime())) return { ok: false, error: "Choose a valid time." };
  const e164 = phone?.trim() ? normalizePhone(phone) : null;
  if (phone?.trim() && !e164) return { ok: false, error: "Enter a phone number such as (713) 995-4343." };
  if (!when && !e164) return { ok: false, error: "Nothing to change." };
  return call("update_group_pickup", {
    p_group_id: groupId,
    p_expected_version: version,
    p_scheduled_for: when?.toISOString() ?? null,
    p_phone: e164,
  });
}

/**
 * A full refund of what remains of the order's card payment (ADR-074; owner: Kitchen
 * managers and the admin). The authenticator code is verified first, which gives the
 * session a fresh two-step proof; the database then checks payments.refund at every
 * outlet of the order, that proof (five minutes), the reason and the amount, queues
 * the refund and audits it. It is sent at once when Stripe answers, else by the
 * payments job with the same idempotency key.
 */
export async function refundOrder(orderId: string, reason: string, code: string) {
  const trimmed = String(reason ?? "")
    .trim()
    .slice(0, 300);
  const digits = String(code ?? "").replace(/\s/g, "");
  if (trimmed.length < 3) return { ok: false, error: "Give a reason for the refund." };
  if (!/^\d{6}$/.test(digits)) return { ok: false, error: "Enter the 6-digit code from your authenticator app." };

  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data: factors } = await context.client.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (!factor) return { ok: false, error: "Set up two-step verification before refunding." };
  const { error: verifyError } = await context.client.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: digits,
  });
  if (verifyError) return { ok: false, error: "That code is not valid. Check the time on your phone and try again." };

  const { error } = await context.client.rpc("request_refund", { p_order_id: orderId, p_reason: trimmed });
  revalidatePath("/admin", "layout");
  if (error) return friendly(error.message);
  try {
    await runPaymentSweep();
  } catch (sweepError) {
    // Queued: the payments job sends it.
    console.error("refund: sending now failed", sweepError instanceof Error ? sweepError.message : sweepError);
  }
  return { ok: true };
}

/** FR-S-07: the full amount, cash (with the amount received) or card at the counter. */
export async function recordPayment(
  orderId: string,
  method: "cash" | "card_present",
  amountCents: number,
  receivedCents?: number,
) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return { ok: false, error: "Invalid amount." };
  if (method === "cash" && (!Number.isSafeInteger(receivedCents) || (receivedCents ?? 0) < amountCents)) {
    return { ok: false, error: "The cash received must cover the total." };
  }
  return call("record_counter_payment", {
    p_order_id: orderId,
    p_method: method,
    p_amount_cents: amountCents,
    p_received_cents: method === "cash" ? receivedCents : null,
  });
}
