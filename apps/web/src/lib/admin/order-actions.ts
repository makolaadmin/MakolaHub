"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { normalizePhone } from "@/lib/checkout/contact";
import { runPaymentSweep, stripeConfig } from "@/lib/payments/stripe";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import type { GroupStatus } from "./orders";
import { awaitAnswer, heldByShop, orderChange } from "./shop-request";
import { reportUnexpected } from "@/lib/observability/report";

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
  /** The shop was asked and has not answered yet (ADR-157). */
  readonly waiting?: boolean;
}

function friendly(message: string): ActionResult {
  const owner = notOwnerMessage(message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(message)) {
    case "STALE":
      return { ok: false, stale: true, error: "Already updated. The order has been refreshed." };
    case "FORBIDDEN":
      if (message.includes("nobody marked collected"))
        return { ok: false, error: "Only a manager can settle an order nobody marked collected." };
      return message.includes("MFA") || message.includes("after_accept")
        ? { ok: false, error: "Cancelling an accepted order needs a manager." }
        : { ok: false, error: "You don't have permission to do that." };
    case "MFA_REQUIRED":
      return { ok: false, error: "This needs two-step verification. Sign in again with your code." };
    case "TRANSITION_NOT_ALLOWED":
      return { ok: false, error: message.split(": ").slice(1).join(": ") || "That step is not possible now." };
    case "PAYMENT_REQUIRED":
      return { ok: false, error: "Record the payment before handing the order over." };
    case "CONFLICT":
      return { ok: false, waiting: true, error: "The shop has not answered the last change yet." };
    case "UNDO_WINDOW_PASSED":
      return { ok: false, error: "It has been ready for more than 5 minutes; it can no longer be undone." };
    case "OUTLET_CLOSED":
      return { ok: false, error: "We are closed at that time." };
    case "INVALID_INPUT":
      return { ok: false, error: message.split(": ").slice(1).join(": ") || "Check the details." };
    case "STEP_UP_REQUIRED":
      return { ok: false, error: "Enter a current code from your authenticator app." };
    default:
      reportUnexpected("admin/order-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function call(fn: string, args: Record<string, unknown>, groupId?: string): Promise<ActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc(fn as never, args as never);
  const change = error && heldByShop(error.message) ? orderChange(fn, args) : null;
  const result =
    change && groupId
      ? await askShop(context.client, groupId, change[0], change[1])
      : error
        ? friendly(error.message)
        : { ok: true };
  revalidatePath("/admin", "layout");
  return result;
}

/**
 * The shop's own server holds the order (ADR-157): it is asked for the change, and usually
 * answers while the page waits. Unanswered, the order's page says so until it does.
 */
async function askShop(
  client: Awaited<ReturnType<typeof requireWorkspace>>["context"]["client"],
  groupId: string,
  kind: string,
  args: Record<string, unknown>,
): Promise<ActionResult> {
  const { data, error } = await client.rpc("request_shop_change", {
    p_group_id: groupId,
    p_kind: kind,
    p_args: args as never,
  });
  if (error) return friendly(error.message);
  const answer = await awaitAnswer(client, (data as { request_id: string }).request_id);
  if (answer.state === "done") return { ok: true };
  if (answer.state === "refused") return friendly(answer.message);
  return { ok: false, waiting: true, error: "Sent to the shop. It has not answered yet." };
}

const MOVES: ReadonlySet<GroupStatus> = new Set(["accepted", "preparing", "ready", "completed", "cancelled"]);

/** Accept, start, ready, picked up, undo ready (→ preparing), or cancel with a reason. */
export async function moveGroup(groupId: string, to: GroupStatus, version: number, reason?: string) {
  if (!MOVES.has(to) || !Number.isInteger(version)) return { ok: false, error: "That step is not possible." };
  const trimmed = reason?.trim().slice(0, 300) || null;
  if (to === "cancelled" && !trimmed) return { ok: false, error: "Give a reason for cancelling." };
  const result = await call(
    "transition_fulfillment",
    {
      p_group_id: groupId,
      p_to: to,
      p_expected_version: version,
      p_reason: trimmed,
    },
    groupId,
  );
  // A cancelled part of a card-paid order is refunded automatically (ADR-090).
  if (result.ok && to === "cancelled") await sendRefundsNow();
  return result;
}

/**
 * Settles an order nobody marked collected an hour after pickup (ADR-103): the customer
 * collected it, or did not come (cancelled as Not collected, the charge kept). Managers only;
 * the database checks orders.cancel.after_accept at the outlet.
 */
export async function resolveUnknown(groupId: string, outcome: "collected" | "no_show", version: number) {
  if ((outcome !== "collected" && outcome !== "no_show") || !Number.isInteger(version)) {
    return { ok: false, error: "That step is not possible." };
  }
  return call(
    "resolve_unknown_order",
    { p_group_id: groupId, p_outcome: outcome, p_expected_version: version },
    groupId,
  );
}

/**
 * Takes a missing item out of the order (M5.4, ADR-090; owner decision 2026-12-22): packing
 * staff with orders.fulfill, with a reason. The database works out its amount (the line's own,
 * discount and tax included), refunds a card payment that much at once, and emails the
 * customer a few minutes later.
 */
export async function removeItem(groupId: string, itemId: string, quantity: number, reason: string, version: number) {
  const trimmed = String(reason ?? "")
    .trim()
    .slice(0, 300);
  if (trimmed.length < 3) return { ok: false, error: "Give a reason, such as “Out of stock”." };
  if (!(quantity > 0) || !Number.isInteger(version)) return { ok: false, error: "Choose how many to take out." };
  const result = await call(
    "remove_order_item",
    {
      p_item_id: itemId,
      p_quantity: quantity,
      p_reason: trimmed,
      p_expected_version: version,
    },
    groupId,
  );
  if (result.ok) await sendRefundsNow();
  return result;
}

/** A refund queued with a change goes out now when Stripe answers; else the payments job sends it. */
async function sendRefundsNow() {
  // No Stripe keys (card payments off): nothing can have been paid by card.
  if (!stripeConfig().configured) return;
  try {
    await runPaymentSweep();
  } catch (sweepError) {
    console.error("refund: sending now failed", sweepError instanceof Error ? sweepError.message : sweepError);
  }
}

/** "Start now" for a scheduled group. */
export async function startGroupNow(groupId: string, version: number) {
  return call("release_group_now", { p_group_id: groupId, p_expected_version: version }, groupId);
}

/** Change the pickup time (ISO instant) and/or the contact phone before Ready. */
export async function changePickup(groupId: string, version: number, pickupAt: string | null, phone: string | null) {
  const when = pickupAt ? new Date(pickupAt) : null;
  if (when && Number.isNaN(when.getTime())) return { ok: false, error: "Choose a valid time." };
  const e164 = phone?.trim() ? normalizePhone(phone) : null;
  if (phone?.trim() && !e164) return { ok: false, error: "Enter a phone number such as (713) 995-4343." };
  if (!when && !e164) return { ok: false, error: "Nothing to change." };
  return call(
    "update_group_pickup",
    {
      p_group_id: groupId,
      p_expected_version: version,
      p_scheduled_for: when?.toISOString() ?? null,
      p_phone: e164,
    },
    groupId,
  );
}

/**
 * A full refund of what remains of the order's card payment (ADR-074; owner: Kitchen
 * managers and the admin), or of one part of it (ADR-090). The authenticator code is
 * verified first, which gives the session a fresh two-step proof; the database then checks
 * payments.refund at every outlet of the order (or at the part's outlet only), that proof
 * (five minutes), the reason and the amount, queues the refund and audits it. It is sent at
 * once when Stripe answers, else by the payments job with the same idempotency key.
 */
export async function refundOrder(orderId: string, reason: string, code: string, groupId?: string) {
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

  const { error } = await context.client.rpc("request_refund", {
    p_order_id: orderId,
    p_reason: trimmed,
    ...(groupId ? { p_group_id: groupId } : {}),
  });
  revalidatePath("/admin", "layout");
  if (error) return friendly(error.message);
  await sendRefundsNow();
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
