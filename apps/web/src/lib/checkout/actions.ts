"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createEphemeralClient } from "@makola/auth/server";
import { checkSameOrigin } from "@makola/auth";
import { getAppOrigin } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { getCustomer } from "@/lib/auth/customer";
import { readCartLines, writeCartLines } from "@/lib/cart/cart";
import { lineKey } from "@/lib/cart/codec";
import { getCurrentApp } from "@/lib/current-app";
import {
  changedTotal,
  guestTokenFor,
  isOrderRef,
  isOrderToken,
  kitchenDivisionId,
  normalizeCode,
  orderBody,
  orderErrorMessage,
  quoteKitchen,
  rememberGuestOrder,
  splitKitchenLines,
  type QuoteResult,
  type SavingChoice,
} from "./checkout";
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
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function assertKitchenRequest(): Promise<void> {
  if ((await getCurrentApp()) !== "kitchen") throw new Error("checkout: Kitchen only");
  // Server Actions already refuse cross-site posts; this keeps the rule explicit.
  if (!checkSameOrigin(await headers(), getAppOrigin("kitchen")).ok) throw new Error("checkout: cross-origin");
}

/** The code or points in a checkout post: a code that is not a code is dropped. */
function savingFrom(code: string, useReward: boolean): SavingChoice | null {
  const normalized = code ? normalizeCode(code) : null;
  if (normalized) return { code: normalized };
  return useReward ? { useReward: true } : null;
}

/**
 * Prices the Kitchen part of the cart again with a promo code or points (FR-C-23,
 * ADR-079). The browser names the code or asks for points; api.quote_cart decides what
 * they are worth, and api.place_order decides again when the order is placed.
 */
export async function requoteKitchen(input: {
  when: string;
  code?: string;
  useReward?: boolean;
}): Promise<QuoteResult> {
  await assertKitchenRequest();
  const when = typeof input?.when === "string" ? input.when.slice(0, 40) : "asap";
  const scheduledFor = when === "asap" ? null : new Date(when);
  if (scheduledFor && Number.isNaN(scheduledFor.getTime())) return { ok: false, message: "Choose a pickup time." };
  const code = typeof input?.code === "string" ? input.code.slice(0, 40) : "";
  if (code && !normalizeCode(code)) return { ok: false, message: "Codes are 4 to 20 letters and numbers." };
  const { kitchen } = await splitKitchenLines(await readCartLines());
  if (kitchen.length === 0) return { ok: false, message: "Your cart has no Kitchen items." };
  const customer = await getCustomer();
  return quoteKitchen(customer?.client ?? createEphemeralClient(), {
    divisionId: await kitchenDivisionId(),
    lines: kitchen,
    scheduledFor: scheduledFor?.toISOString() ?? null,
    saving: savingFrom(code, input?.useReward === true),
  });
}

/**
 * Places the Kitchen part of the cart (FR-C-14…20). The browser sends a pickup
 * time, contact details, a note, the total it was shown and an idempotency key it
 * made when the page opened; lines and prices come from the cart cookie and the
 * order core. A retry with the same key returns the same order (FR-C-18).
 */
export async function placeKitchenOrder(_previous: CheckoutState, form: FormData): Promise<CheckoutState> {
  await assertKitchenRequest();
  const key = text(form, "idempotencyKey", 36);
  const expected = Number(text(form, "expectedTotal", 12));
  const when = text(form, "when", 40);
  const firstName = text(form, "firstName", 60);
  const lastName = text(form, "lastName", 60);
  // The order keeps one contact name (orders.contact_name): "First Last".
  const name = [firstName, lastName].filter(Boolean).join(" ");
  const email = text(form, "email", 254).toLowerCase();
  const phoneInput = text(form, "phone", 30);
  const note = text(form, "note", 500);
  // Pay now (ADR-074): only while the server has Stripe; the database checks the outlet.
  const payNow = text(form, "payment", 20) === "card";
  // A code or points (ADR-079): the database prices them; the total shown must still match.
  const saving = savingFrom(text(form, "couponCode", 40), text(form, "useReward", 1) === "1");

  if (!UUID.test(key) || !Number.isSafeInteger(expected) || expected < 0) {
    return { status: "error", message: "Please reload the page and try again." };
  }
  const scheduledFor = when === "asap" ? null : new Date(when);
  if (scheduledFor && Number.isNaN(scheduledFor.getTime())) {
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

  const { kitchen } = await splitKitchenLines(await readCartLines());
  if (kitchen.length === 0) return { status: "error", message: "Your cart has no Kitchen items." };
  if (payNow && (!stripeConfig().configured || expected < STRIPE_MINIMUM_CENTS)) {
    return { status: "error", message: "Paying online is not available right now. Choose Pay at pickup." };
  }

  const client = customer?.client ?? createEphemeralClient();
  const payload = {
    ...orderBody({
      divisionId: await kitchenDivisionId(),
      lines: kitchen,
      scheduledFor: scheduledFor?.toISOString() ?? null,
      saving,
    }),
    customer: { name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) },
    idempotency_key: key,
    expected_total_cents: expected,
    ...(note ? { customer_note: note } : {}),
    ...(payNow ? { payment: "card" } : {}),
  };
  const { data, error } = await client.rpc("place_order", { p: payload });
  if (error) {
    if (makolaErrorCode(error.message) === "PRICE_CHANGED") {
      const total = changedTotal(error.message);
      if (total !== null) return { status: "price_changed", totalCents: total };
    }
    return { status: "error", message: orderErrorMessage(error.message) };
  }

  const result = data as { order_ref: string; public_token: string | null };
  // The ordered lines leave the cart; Store lines stay for the Store's checkout.
  const ordered = new Set(kitchen.map(lineKey));
  await writeCartLines((await readCartLines()).filter((l) => !ordered.has(lineKey(l))));
  if (result.public_token) await rememberGuestOrder(result.order_ref, result.public_token);
  // Pay now: the order waits, held, until the card payment on the Pay page succeeds.
  redirect(`/orders/${encodeURIComponent(result.order_ref)}${payNow ? "/pay" : "?placed=1"}`);
}

/** FR-C-34: the customer cancels while the order is still pending or scheduled, unpaid and in the window. */
export async function cancelKitchenOrder(form: FormData): Promise<void> {
  await assertKitchenRequest();
  const ref = text(form, "ref", 40);
  const token = text(form, "token", 64);
  const customer = await getCustomer();

  if (token && isOrderToken(token)) {
    const { error } = await createEphemeralClient().rpc("cancel_order_by_token", { p_token: token });
    redirect(`/track/${token}?cancel=${error ? "failed" : "done"}`);
  }
  if (!isOrderRef(ref)) redirect("/");
  let failed = true;
  if (customer) failed = Boolean((await customer.client.rpc("cancel_my_order", { p_order_ref: ref })).error);
  const guestToken = failed ? await guestTokenFor(ref) : null;
  if (guestToken) {
    failed = Boolean((await createEphemeralClient().rpc("cancel_order_by_token", { p_token: guestToken })).error);
  }
  redirect(`/orders/${encodeURIComponent(ref)}?cancel=${failed ? "failed" : "done"}`);
}
