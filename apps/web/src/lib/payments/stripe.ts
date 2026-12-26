import "server-only";
import Stripe from "stripe";
import { makolaErrorCode } from "@makola/domain";
import {
  applyPaymentEvent,
  attachPaymentIntent,
  claimPaymentWork,
  expireCardPayment,
  recordRefundAttempt,
  type CardPaymentRecord,
  type PaymentWork,
} from "@makola/database/admin";
import { readStripeConfig, type StripeConfig, type StripeEnv } from "./config";
import type { StripeAnswer } from "./status";
import { intentSnapshot, refundNeedsLookup, refundSnapshot } from "./stripe-events";

/**
 * Every call to Stripe (ADR-074). The secret key stays on the server; the browser
 * gets the publishable key and one PaymentIntent's client secret. Database writes
 * go through `@makola/database/admin`, whose functions check amounts, currency and
 * mode again.
 */

export function stripeConfig(): StripeConfig {
  return readStripeConfig(process.env as StripeEnv);
}

let cached: { key: string; client: Stripe } | null = null;

function client(): { stripe: Stripe; live: boolean } {
  const config = stripeConfig();
  if (!config.configured) throw new Error(`stripe: ${config.problem}`);
  if (cached?.key !== config.secretKey) {
    cached = {
      key: config.secretKey,
      client: new Stripe(config.secretKey, { maxNetworkRetries: 2, timeout: 20_000 }),
    };
  }
  return { stripe: cached.client, live: config.mode === "live" };
}

/** Whose account the secret key opens, for Admin → Settings. It only reads, and does not wait long. */
export async function askStripeAccount(): Promise<StripeAnswer> {
  try {
    const account = await client().stripe.accounts.retrieveCurrent({}, { timeout: 5_000, maxNetworkRetries: 0 });
    const name = account.settings?.dashboard?.display_name || account.business_profile?.name || null;
    return { kind: "account", name, canCharge: account.charges_enabled };
  } catch (error) {
    if (error instanceof Stripe.errors.StripePermissionError) return { kind: "limited" };
    if (error instanceof Stripe.errors.StripeAuthenticationError) return { kind: "refused" };
    return { kind: "silent" };
  }
}

/** Verifies a webhook's signature on its raw body; throws when it does not match. */
export function verifyWebhook(raw: string, signature: string): Stripe.Event {
  const config = stripeConfig();
  if (!config.configured) throw new Error(`stripe: ${config.problem}`);
  return client().stripe.webhooks.constructEvent(raw, signature, config.webhookSecret);
}

export function isLiveMode(): boolean {
  return client().live;
}

async function retrieveIntent(intentId: string): Promise<Stripe.PaymentIntent> {
  return client().stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] });
}

/** Asks Stripe about a PaymentIntent and applies what it says (same function as the webhook). */
export async function syncPaymentIntent(intentId: string): Promise<Stripe.PaymentIntent> {
  const intent = await retrieveIntent(intentId);
  await applyPaymentEvent(intentSnapshot(intent));
  return intent;
}

/** Cancels a PaymentIntent at Stripe; if it can no longer be cancelled, applies its real state. */
async function cancelIntent(intentId: string): Promise<void> {
  try {
    const intent = await client().stripe.paymentIntents.cancel(intentId, { cancellation_reason: "abandoned" });
    await applyPaymentEvent(intentSnapshot(intent));
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      await syncPaymentIntent(intentId);
      return;
    }
    throw error;
  }
}

export type IntentResult =
  | { readonly kind: "pay"; readonly clientSecret: string; readonly intentId: string }
  | { readonly kind: "settled"; readonly status: string }
  | { readonly kind: "closed" };

const OPEN = new Set(["requires_payment_method", "requires_confirmation", "requires_action"]);

/**
 * The PaymentIntent for a card payment: made once for the payment's database amount
 * (Stripe idempotency key from the payment id), or resumed. The caller has checked
 * that the customer sees this order.
 */
export async function ensurePaymentIntent(payment: CardPaymentRecord): Promise<IntentResult> {
  const { stripe, live } = client();
  if (payment.livemode !== null && payment.livemode !== live) return { kind: "closed" };

  if (payment.intent_id) {
    const intent = await retrieveIntent(payment.intent_id);
    if (OPEN.has(intent.status) && payment.status === "pending" && Date.parse(payment.expires_at) > Date.now()) {
      if (!intent.client_secret) return { kind: "closed" };
      return { kind: "pay", clientSecret: intent.client_secret, intentId: intent.id };
    }
    await applyPaymentEvent(intentSnapshot(intent));
    return intent.status === "succeeded" || intent.status === "processing"
      ? { kind: "settled", status: intent.status }
      : { kind: "closed" };
  }

  if (payment.status !== "pending" || Date.parse(payment.expires_at) <= Date.now()) return { kind: "closed" };
  const intent = await stripe.paymentIntents.create(
    {
      amount: payment.amount_cents,
      currency: payment.currency.toLowerCase(),
      // Cards, Apple Pay and Google Pay, all completed on this page.
      automatic_payment_methods: { enabled: true, allow_redirects: "never" },
      description: `Makola order ${payment.order_ref}`,
      metadata: {
        makola_payment_id: payment.payment_id,
        makola_order_id: payment.order_id,
        makola_order_ref: payment.order_ref,
      },
    },
    { idempotencyKey: `makola-pi-${payment.payment_id}` },
  );
  try {
    await attachPaymentIntent({
      paymentId: payment.payment_id,
      intentId: intent.id,
      livemode: intent.livemode,
      amountCents: intent.amount,
      currency: intent.currency,
    });
  } catch (error) {
    // Closed meanwhile (expired, or cancelled by the customer): nothing may be paid.
    if (makolaErrorCode(error instanceof Error ? error.message.replace(/^[a-zA-Z]+: /, "") : "")) {
      await cancelIntent(intent.id).catch(() => undefined);
      return { kind: "closed" };
    }
    throw error;
  }
  if (!intent.client_secret) return { kind: "closed" };
  return { kind: "pay", clientSecret: intent.client_secret, intentId: intent.id };
}

// ---------------------------------------------------------------------------
// The payments job (defect B): pg_cron → POST /api/payments/sweep → here
// ---------------------------------------------------------------------------

export interface SweepResult {
  readonly payments: number;
  readonly refunds: number;
  readonly errors: number;
}

export async function runPaymentSweep(): Promise<SweepResult> {
  const work = await claimPaymentWork(20);
  const live = client().live;
  let errors = 0;
  for (const payment of work.payments) {
    try {
      await checkPayment(payment, live);
    } catch (error) {
      errors++;
      console.error("payments sweep: payment", payment.payment_id, describe(error));
    }
  }
  for (const refund of work.refunds) {
    try {
      await sendRefund(refund, live);
    } catch (error) {
      errors++;
      console.error("payments sweep: refund", refund.refund_id, describe(error));
    }
  }
  return { payments: work.payments.length, refunds: work.refunds.length, errors };
}

/** Stripe first: paid → released; processing → later; otherwise cancelled there, then here. */
async function checkPayment(payment: PaymentWork["payments"][number], live: boolean): Promise<void> {
  if (!payment.intent_id) {
    if (payment.status === "pending") await expireCardPayment(payment.payment_id);
    return;
  }
  if (payment.livemode !== null && payment.livemode !== live) return; // the other mode's server handles it
  const intent = await retrieveIntent(payment.intent_id);
  if (OPEN.has(intent.status)) {
    await cancelIntent(intent.id);
  } else {
    await applyPaymentEvent(intentSnapshot(intent));
  }
}

const FINAL_REFUND_ERRORS = new Set(["charge_already_refunded", "amount_too_large", "charge_disputed"]);

/**
 * Sends a queued refund, or checks one Stripe has not settled. The same idempotency
 * key on every attempt; after a day (when Stripe forgets keys) it first looks for
 * the refund at Stripe by its metadata, so a retry never refunds twice, even after
 * "Try again" reset the attempts.
 */
async function sendRefund(refund: PaymentWork["refunds"][number], live: boolean): Promise<void> {
  const { stripe } = client();
  if (!refund.intent_id || (refund.livemode !== null && refund.livemode !== live)) return;

  if (refund.status === "sent" && refund.refund_reference) {
    const found = await stripe.refunds.retrieve(refund.refund_reference);
    await applyPaymentEvent(refundSnapshot(found, live));
    return;
  }

  try {
    if (refundNeedsLookup(refund.created_at)) {
      const listed = await stripe.refunds.list({ payment_intent: refund.intent_id, limit: 100 });
      const existing = listed.data.find((r) => r.metadata?.makola_refund_id === refund.refund_id);
      if (existing) {
        await recordRefundAttempt(refund.refund_id, {
          ok: true,
          status: existing.status ?? "pending",
          provider_reference: existing.id,
          amount: existing.amount,
        });
        return;
      }
    }
    const created = await stripe.refunds.create(
      {
        payment_intent: refund.intent_id,
        amount: refund.amount_cents,
        metadata: { makola_refund_id: refund.refund_id, makola_order_id: refund.order_id },
      },
      { idempotencyKey: `makola-refund-${refund.idempotency_key}` },
    );
    await recordRefundAttempt(refund.refund_id, {
      ok: true,
      status: created.status ?? "pending",
      provider_reference: created.id,
      amount: created.amount,
      failure: created.failure_reason ?? null,
    });
  } catch (error) {
    const final = error instanceof Stripe.errors.StripeInvalidRequestError && FINAL_REFUND_ERRORS.has(error.code ?? "");
    await recordRefundAttempt(refund.refund_id, { ok: false, error: describe(error), final });
  }
}

function describe(error: unknown): string {
  if (error instanceof Stripe.errors.StripeError) return `${error.type}: ${error.message}`.slice(0, 300);
  return (error instanceof Error ? error.message : String(error)).slice(0, 300);
}
