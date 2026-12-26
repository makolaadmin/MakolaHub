import type Stripe from "stripe";

/**
 * Translates a verified Stripe event into the input of `api.apply_payment_event`
 * (ADR-074). Pure and unit-tested. Every event is translated, even ones we do not
 * act on (`object: "other"`), so each is recorded once and a replay is recognised.
 * Only ids, amounts, states, the card brand and last 4 cross over; never a card
 * number, a client secret or customer details.
 */
export interface PaymentEventInput {
  readonly id: string;
  readonly type: string;
  readonly object: "payment_intent" | "charge" | "refund" | "dispute" | "other";
  readonly livemode: boolean;
  readonly created: string;
  readonly intent_id?: string;
  readonly payment_id?: string;
  readonly order_id?: string;
  readonly amount?: number;
  readonly amount_received?: number;
  readonly currency?: string;
  readonly status?: string;
  readonly failure_message?: string;
  readonly card_brand?: string;
  readonly card_last4?: string;
  readonly wallet?: string;
  readonly refund_id?: string;
  readonly refund_amount?: number;
  readonly refund_status?: string;
  readonly makola_refund_id?: string;
  readonly refund_failure?: string;
  readonly dispute_id?: string;
  readonly dispute_status?: string;
  readonly dispute_reason?: string;
  readonly dispute_amount?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAYMENT_INTENT_TYPES = new Set([
  "payment_intent.processing",
  "payment_intent.requires_action",
  "payment_intent.payment_failed",
  "payment_intent.succeeded",
  "payment_intent.canceled",
]);
const CHARGE_TYPES = new Set(["charge.succeeded", "charge.updated"]);
const REFUND_TYPES = new Set(["refund.created", "refund.updated", "refund.failed", "charge.refund.updated"]);
const DISPUTE_TYPES = new Set([
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "charge.dispute.funds_withdrawn",
  "charge.dispute.funds_reinstated",
]);

const idOf = (value: string | { id: string } | null | undefined): string | undefined =>
  typeof value === "string" ? value : (value?.id ?? undefined);

const text = (value: string | null | undefined, max: number): string | undefined =>
  value ? value.slice(0, max) : undefined;

/** Our ids, as the server put them in the PaymentIntent's metadata. */
function ours(metadata: Stripe.Metadata | null | undefined): { payment_id?: string; order_id?: string } {
  const payment = metadata?.makola_payment_id;
  const order = metadata?.makola_order_id;
  return {
    ...(payment && UUID.test(payment) ? { payment_id: payment.toLowerCase() } : {}),
    ...(order && UUID.test(order) ? { order_id: order.toLowerCase() } : {}),
  };
}

function cardOf(details: Stripe.Charge.PaymentMethodDetails | null | undefined) {
  const card = details?.card;
  if (!card) return {};
  const last4 = card.last4 && /^\d{4}$/.test(card.last4) ? card.last4 : undefined;
  const wallet = card.wallet?.type && /^[a-z_]{1,30}$/.test(card.wallet.type) ? card.wallet.type : undefined;
  return {
    ...(card.brand ? { card_brand: card.brand.slice(0, 20) } : {}),
    ...(last4 ? { card_last4: last4 } : {}),
    ...(wallet ? { wallet } : {}),
  };
}

export function translateStripeEvent(event: Stripe.Event): PaymentEventInput {
  const base = {
    id: event.id,
    type: event.type,
    livemode: event.livemode,
    created: new Date(event.created * 1000).toISOString(),
  };

  if (PAYMENT_INTENT_TYPES.has(event.type)) {
    return intentObservation(base, event.data.object as Stripe.PaymentIntent);
  }

  if (CHARGE_TYPES.has(event.type)) {
    const charge = event.data.object as Stripe.Charge;
    const intent = idOf(charge.payment_intent);
    if (!intent || charge.status !== "succeeded") return { ...base, object: "other" };
    return {
      ...base,
      object: "charge",
      intent_id: intent,
      ...ours(charge.metadata),
      amount: charge.amount,
      currency: charge.currency,
      ...cardOf(charge.payment_method_details),
    };
  }

  if (REFUND_TYPES.has(event.type)) {
    const refund = event.data.object as Stripe.Refund;
    const intent = idOf(refund.payment_intent);
    if (!intent) return { ...base, object: "other" };
    const mine = refund.metadata?.makola_refund_id;
    return {
      ...base,
      object: "refund",
      intent_id: intent,
      currency: refund.currency,
      refund_id: refund.id,
      refund_amount: refund.amount,
      refund_status: refund.status ?? "pending",
      ...(mine && UUID.test(mine) ? { makola_refund_id: mine.toLowerCase() } : {}),
      ...(refund.failure_reason ? { refund_failure: text(refund.failure_reason, 300) } : {}),
    };
  }

  if (DISPUTE_TYPES.has(event.type)) {
    const dispute = event.data.object as Stripe.Dispute;
    const intent = idOf(dispute.payment_intent);
    if (!intent) return { ...base, object: "other" };
    return {
      ...base,
      object: "dispute",
      intent_id: intent,
      currency: dispute.currency,
      dispute_id: dispute.id,
      dispute_status: dispute.status,
      dispute_amount: dispute.amount,
      ...(dispute.reason ? { dispute_reason: text(dispute.reason, 60) } : {}),
    };
  }

  return { ...base, object: "other" };
}

/**
 * What the server saw when it asked Stripe about a PaymentIntent (the Pay page on
 * return, the payments job). Its id is stable per state, so seeing the same state
 * twice is a replay.
 */
export function intentSnapshot(intent: Stripe.PaymentIntent, now: Date = new Date()): PaymentEventInput {
  return intentObservation(
    {
      id: `sync:${intent.id}:${intent.status}`,
      type: `sync.payment_intent.${intent.status}`,
      livemode: intent.livemode,
      created: now.toISOString(),
    },
    intent,
  );
}

function intentObservation(
  base: Pick<PaymentEventInput, "id" | "type" | "livemode" | "created">,
  intent: Stripe.PaymentIntent,
): PaymentEventInput {
  const charge = typeof intent.latest_charge === "object" && intent.latest_charge ? intent.latest_charge : null;
  return {
    ...base,
    object: "payment_intent",
    intent_id: intent.id,
    ...ours(intent.metadata),
    amount: intent.amount,
    amount_received: intent.amount_received,
    currency: intent.currency,
    status: intent.status,
    ...(intent.last_payment_error?.message ? { failure_message: text(intent.last_payment_error.message, 300) } : {}),
    ...(charge ? cardOf(charge.payment_method_details) : {}),
  };
}

/** A refund as the server saw it when it asked Stripe (a Refund carries no mode: the server's). */
export function refundSnapshot(refund: Stripe.Refund, livemode: boolean, now: Date = new Date()): PaymentEventInput {
  return translateStripeEvent({
    id: `sync:${refund.id}:${refund.status ?? "pending"}`,
    type: "refund.updated",
    livemode,
    created: Math.floor(now.getTime() / 1000),
    data: { object: refund },
  } as unknown as Stripe.Event);
}

/** Stripe forgets idempotency keys after 24 hours; an hour's margin. */
const KEY_MEMORY_MS = 23 * 3600_000;

/**
 * Whether a refund must first be looked up at Stripe (by its `makola_refund_id`
 * metadata) before it is created: once it is old enough that Stripe may have
 * forgotten its idempotency key. It goes by age alone, never by the attempt count,
 * which "Try again" (`api.retry_refund`) resets (audit MAK-019): an earlier attempt
 * may have reached Stripe even though its reply was lost.
 */
export function refundNeedsLookup(createdAt: string, now: number = Date.now()): boolean {
  const created = Date.parse(createdAt);
  return Number.isNaN(created) || now - created > KEY_MEMORY_MS;
}
