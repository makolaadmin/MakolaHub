"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { createEphemeralClient } from "@makola/auth/server";
import { placeGuestOrder } from "@makola/database/admin";
import { checkSameOrigin } from "@makola/auth";
import { getAppOrigin } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { getCustomer } from "@/lib/auth/customer";
import { clientIpHash } from "@/lib/auth/request";
import { writeCartLines } from "@/lib/cart/cart";
import { getCurrentApp } from "@/lib/current-app";
import {
  changedTotal,
  checkoutCart,
  guestTokenFor,
  isOrderRef,
  isOrderToken,
  normalizeCode,
  orderBody,
  orderErrorMessage,
  quoteOrder,
  rememberGuestOrder,
  type QuoteResult,
  type SavingChoice,
} from "./checkout";
import { checkoutKey, droppedNames } from "./cart-change";
import { isEmail, normalizePhone } from "./contact";
import { STRIPE_MINIMUM_CENTS } from "@/lib/payments/config";
import { stripeConfig } from "@/lib/payments/stripe";
import { TURNSTILE_MESSAGE, verifyTurnstile } from "@/lib/security/turnstile";

export interface CheckoutState {
  readonly status: "idle" | "error" | "price_changed";
  readonly message?: string;
  /** Field errors, by field name. */
  readonly fields?: Readonly<Record<string, string>>;
  /** The server's total when it differs from the one the customer saw (FR-C-19). */
  readonly totalCents?: number;
  /** Lines the page showed that can no longer be ordered, by name (FR-C-13, MAK-015). */
  readonly removed?: readonly string[];
  /** The cart the new total is for: posted again when the customer confirms it. */
  readonly cartKey?: string;
  /** What the customer entered. A form sent before the page is ready is a plain page post: the page is drawn again from this. */
  readonly entered?: CheckoutEntered;
}

export interface CheckoutEntered {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly email: string;
  /** Schedule was chosen; `when` is the time, or "asap" when none was picked yet. */
  readonly later: boolean;
  readonly when: string;
  readonly payNow: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Orders are placed and cancelled on the main site only (ADR-057). */
async function assertMainSite(): Promise<void> {
  if ((await getCurrentApp()) !== "landing") throw new Error("checkout: main site only");
  // Server Actions already refuse cross-site posts; this keeps the rule explicit.
  if (!checkSameOrigin(await headers(), getAppOrigin("landing")).ok) throw new Error("checkout: cross-origin");
}

/** The code or points in a checkout post: a code that is not a code is dropped. */
function savingFrom(code: string, useReward: boolean): SavingChoice | null {
  const normalized = code ? normalizeCode(code) : null;
  if (normalized) return { code: normalized };
  return useReward ? { useReward: true } : null;
}

/**
 * Prices the cart again with a promo code or points (FR-C-23,
 * ADR-079). The browser names the code or asks for points; api.quote_cart decides what
 * they are worth, and api.place_order decides again when the order is placed.
 */
export async function requoteOrder(input: { when: string; code?: string; useReward?: boolean }): Promise<QuoteResult> {
  await assertMainSite();
  const when = typeof input?.when === "string" ? input.when.slice(0, 40) : "asap";
  const scheduledFor = when === "asap" ? null : new Date(when);
  if (scheduledFor && Number.isNaN(scheduledFor.getTime())) return { ok: false, message: "Choose a pickup time." };
  const code = typeof input?.code === "string" ? input.code.slice(0, 40) : "";
  if (code && !normalizeCode(code)) return { ok: false, message: "Codes are 4 to 20 letters and numbers." };
  const [{ items }, customer] = await Promise.all([checkoutCart(), getCustomer()]);
  if (items.length === 0) return { ok: false, message: "Your cart is empty." };
  return quoteOrder(customer?.client ?? createEphemeralClient(), {
    items,
    scheduledFor: scheduledFor?.toISOString() ?? null,
    saving: savingFrom(code, input?.useReward === true),
  });
}

/**
 * Places the cart as one order, with one part per division (FR-C-14…20, ADR-057). The browser sends a pickup
 * time, contact details, a note, the total it was shown and an idempotency key it
 * made when the page opened; lines and prices come from the cart cookie and the
 * order core. A retry with the same key returns the same order (FR-C-18).
 */
export async function placeOrder(_previous: CheckoutState, form: FormData): Promise<CheckoutState> {
  await assertMainSite();
  const entered: CheckoutEntered = {
    firstName: text(form, "firstName", 60),
    lastName: text(form, "lastName", 60),
    phone: text(form, "phone", 30),
    email: text(form, "email", 254),
    later: text(form, "pickupMode", 10) === "later",
    when: text(form, "when", 40),
    // The hidden field follows the choice only once the page is ready; the choice itself always counts.
    payNow: text(form, "payment", 20) === "card" || text(form, "paymentChoice", 20) === "card",
  };
  return { ...(await submitOrder(form, entered)), entered };
}

async function submitOrder(form: FormData, entered: CheckoutEntered): Promise<CheckoutState> {
  const key = text(form, "idempotencyKey", 36);
  const expected = Number(text(form, "expectedTotal", 12));
  const { when, firstName, lastName, payNow } = entered;
  // The order keeps one contact name (orders.contact_name): "First Last".
  const name = [firstName, lastName].filter(Boolean).join(" ");
  const email = entered.email.toLowerCase();
  const phoneInput = entered.phone;
  const note = text(form, "note", 500);
  // A code or points (ADR-079): the database prices them; the total shown must still match.
  const saving = savingFrom(text(form, "couponCode", 40), text(form, "useReward", 1) === "1");

  if (!UUID.test(key) || !Number.isSafeInteger(expected) || expected < 0) {
    return { status: "error", message: "Please reload the page and try again." };
  }
  const scheduledFor = when === "asap" ? null : new Date(when);
  // Schedule chosen and sent before the page was ready: no time was picked, and it must not go out as ASAP.
  if ((entered.later && !scheduledFor) || (scheduledFor && Number.isNaN(scheduledFor.getTime()))) {
    return { status: "error", fields: { when: "Choose a pickup time." } };
  }

  const customer = await getCustomer();
  const phone = phoneInput ? normalizePhone(phoneInput) : null;
  const fields: Record<string, string> = {};
  if (!firstName) fields.firstName = "Enter your first name.";
  if (!lastName) fields.lastName = "Enter your last name.";
  if (!customer && !isEmail(email)) fields.email = "Enter your email.";
  if (customer && email && !isEmail(email)) fields.email = "Enter a valid email.";
  if (phoneInput && !phone) fields.phone = "Enter a valid phone number.";
  if (!phoneInput) fields.phone = "Enter your phone number.";
  if (Object.keys(fields).length) return { status: "error", fields };
  // Guests only (G-5, ADR-077); off until the Turnstile keys are set.
  if (!customer && (await verifyTurnstile(form.get("cf-turnstile-response"))) !== "ok") {
    return { status: "error", message: TURNSTILE_MESSAGE };
  }

  const { items, staying, leftOut } = await checkoutCart();
  if (items.length === 0) return { status: "error", message: "Your cart is empty." };
  // Pay now (ADR-074): only while the server has Stripe; the database checks the outlet.
  if (payNow && (!stripeConfig().configured || expected < STRIPE_MINIMUM_CENTS)) {
    return { status: "error", message: "Paying online is not available right now. Choose Pay at pickup." };
  }
  // MAK-015: the cart changed after the page was drawn (a line sold out, or was changed in
  // another window). Nothing is placed: the customer sees what dropped out and the new total
  // first. A page that posts no key (an old one) keeps the total check alone.
  const shownKey = text(form, "cartKey", 16000);
  const nowKey = checkoutKey(items.map((i) => i.view));
  if (shownKey && shownKey !== nowKey) {
    const quoted = await quoteOrder(customer?.client ?? createEphemeralClient(), {
      items,
      scheduledFor: scheduledFor?.toISOString() ?? null,
      saving,
    });
    if (!quoted.ok) return { status: "error", message: quoted.message };
    return {
      status: "price_changed",
      totalCents: quoted.quote.totalCents,
      removed: droppedNames(
        shownKey,
        items.map((i) => i.view),
        leftOut,
      ),
      cartKey: nowKey,
    };
  }

  const payload = {
    ...(await orderBody({
      items,
      scheduledFor: scheduledFor?.toISOString() ?? null,
      saving,
    })),
    customer: { name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) },
    idempotency_key: key,
    expected_total_cents: expected,
    ...(note ? { customer_note: note } : {}),
    ...(payNow ? { payment: "card" } : {}),
  };
  // A signed-in customer orders with their own session. A guest's order goes through the
  // server alone, after Turnstile, with a hash of their address for the database's limits
  // (ADR-130): the publishable key cannot place orders.
  const answer = customer
    ? await customer.client
        .rpc("place_order", { p: payload })
        .then(({ data, error }) =>
          error
            ? ({ ok: false, message: error.message } as const)
            : ({ ok: true, result: data as { order_ref: string; public_token: string | null } } as const),
        )
    : await placeGuestOrder(payload, await clientIpHash());
  if (!answer.ok) {
    // MAK-009: the time was offered when the page was drawn and has since passed, or is past
    // the 3 days the page offers (D-8, 0160). The page reads the pickup times again, and the
    // customer chooses another.
    if (answer.message.includes("pickup time is no longer offered")) {
      refresh();
      return { status: "error", fields: { when: "That pickup time is no longer offered. Choose another." } };
    }
    if (makolaErrorCode(answer.message) === "PRICE_CHANGED") {
      const total = changedTotal(answer.message);
      if (total !== null) return { status: "price_changed", totalCents: total };
    }
    return { status: "error", message: orderErrorMessage(answer.message) };
  }

  const result = answer.result;
  // The ordered lines leave the cart, and so do sold-out ones; what cannot be ordered yet stays.
  await writeCartLines(staying);
  if (result.public_token) await rememberGuestOrder(result.order_ref, result.public_token);
  // Pay now: the order waits, held, until the card payment on the Pay page succeeds.
  redirect(`/orders/${encodeURIComponent(result.order_ref)}${payNow ? "/pay" : "?placed=1"}`);
}

/** FR-C-34: the customer cancels while the order is still pending or scheduled, unpaid and in the window. */
export async function cancelOrder(form: FormData): Promise<void> {
  await assertMainSite();
  const ref = text(form, "ref", 40);
  const token = text(form, "token", 64);
  const customer = await getCustomer();

  if (token && isOrderToken(token)) {
    const answer = await createEphemeralClient().rpc("cancel_order_by_token", { p_token: token });
    redirect(`/track/${token}?cancel=${cancelWord(answer)}`);
  }
  if (!isOrderRef(ref)) redirect("/");
  let word: CancelWord = "failed";
  if (customer) word = cancelWord(await customer.client.rpc("cancel_my_order", { p_order_ref: ref }));
  const guestToken = word === "failed" ? await guestTokenFor(ref) : null;
  if (guestToken) {
    word = cancelWord(await createEphemeralClient().rpc("cancel_order_by_token", { p_token: guestToken }));
  }
  redirect(`/orders/${encodeURIComponent(ref)}?cancel=${word}`);
}

type CancelWord = "done" | "asked" | "failed";

/** "asked": the shop's own server holds the order and was asked to cancel it (ADR-157). */
function cancelWord(answer: { data: unknown; error: unknown }): CancelWord {
  if (answer.error) return "failed";
  return (answer.data as { cancel_asked?: boolean } | null)?.cancel_asked ? "asked" : "done";
}
