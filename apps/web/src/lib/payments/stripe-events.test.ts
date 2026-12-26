import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { intentSnapshot, refundNeedsLookup, refundSnapshot, translateStripeEvent } from "./stripe-events";

const PAYMENT = "0b6c1c1e-2f2a-4c8e-9a51-6f0f2d1e7a11";
const ORDER = "7d1f3a52-8c4e-4b0a-a3f1-2e9d5c6b7a80";

function event(type: string, object: unknown, extra: Partial<Stripe.Event> = {}): Stripe.Event {
  return {
    id: "evt_1",
    object: "event",
    type,
    livemode: false,
    created: 1_800_000_000,
    data: { object },
    ...extra,
  } as unknown as Stripe.Event;
}

const intent = (over: Partial<Stripe.PaymentIntent> = {}) =>
  ({
    id: "pi_1",
    object: "payment_intent",
    amount: 1599,
    amount_received: 1599,
    currency: "usd",
    status: "succeeded",
    livemode: false,
    metadata: { makola_payment_id: PAYMENT, makola_order_id: ORDER },
    last_payment_error: null,
    latest_charge: "ch_1",
    ...over,
  }) as unknown as Stripe.PaymentIntent;

describe("Stripe event translation (ADR-074)", () => {
  it("passes a PaymentIntent's state, amounts, ids and event time", () => {
    expect(translateStripeEvent(event("payment_intent.succeeded", intent()))).toEqual({
      id: "evt_1",
      type: "payment_intent.succeeded",
      livemode: false,
      created: "2027-01-15T08:00:00.000Z",
      object: "payment_intent",
      intent_id: "pi_1",
      payment_id: PAYMENT,
      order_id: ORDER,
      amount: 1599,
      amount_received: 1599,
      currency: "usd",
      status: "succeeded",
    });
  });

  it("keeps a decline's message, and drops metadata that is not ours", () => {
    const failed = translateStripeEvent(
      event(
        "payment_intent.payment_failed",
        intent({
          status: "requires_payment_method",
          amount_received: 0,
          metadata: { makola_payment_id: "not-a-uuid" },
          last_payment_error: { message: "Your card was declined." } as Stripe.PaymentIntent.LastPaymentError,
        }),
      ),
    );
    expect(failed).toMatchObject({ status: "requires_payment_method", failure_message: "Your card was declined." });
    expect(failed).not.toHaveProperty("payment_id");
  });

  it("reads the card brand, last 4 and wallet from the charge", () => {
    const charge = {
      id: "ch_1",
      status: "succeeded",
      payment_intent: "pi_1",
      amount: 1599,
      currency: "usd",
      metadata: {},
      payment_method_details: { card: { brand: "visa", last4: "4242", wallet: { type: "apple_pay" } } },
    };
    expect(translateStripeEvent(event("charge.succeeded", charge))).toMatchObject({
      object: "charge",
      intent_id: "pi_1",
      card_brand: "visa",
      card_last4: "4242",
      wallet: "apple_pay",
    });
  });

  it("records refunds made anywhere, with our refund id when we made it", () => {
    const refund = {
      id: "re_1",
      amount: 500,
      currency: "usd",
      status: "succeeded",
      payment_intent: "pi_1",
      metadata: { makola_refund_id: PAYMENT },
    };
    expect(translateStripeEvent(event("refund.updated", refund))).toMatchObject({
      object: "refund",
      intent_id: "pi_1",
      refund_id: "re_1",
      refund_amount: 500,
      refund_status: "succeeded",
      makola_refund_id: PAYMENT,
    });
    expect(translateStripeEvent(event("charge.refund.updated", { ...refund, metadata: {} }))).not.toHaveProperty(
      "makola_refund_id",
    );
  });

  it("turns a chargeback into a dispute", () => {
    const dispute = {
      id: "dp_1",
      amount: 1599,
      currency: "usd",
      status: "needs_response",
      reason: "fraudulent",
      payment_intent: "pi_1",
    };
    expect(translateStripeEvent(event("charge.dispute.created", dispute))).toMatchObject({
      object: "dispute",
      dispute_id: "dp_1",
      dispute_status: "needs_response",
      dispute_reason: "fraudulent",
    });
  });

  it("still records events it does not act on, so replays are recognised", () => {
    expect(translateStripeEvent(event("customer.created", { id: "cus_1" }))).toEqual({
      id: "evt_1",
      type: "customer.created",
      livemode: false,
      created: "2027-01-15T08:00:00.000Z",
      object: "other",
    });
    expect(translateStripeEvent(event("refund.created", { id: "re_2", payment_intent: null }))).toMatchObject({
      object: "other",
    });
  });

  it("names what the server saw by intent and state, so seeing it twice is a replay", () => {
    const now = new Date("2027-01-15T09:00:00Z");
    expect(intentSnapshot(intent({ status: "canceled" }), now)).toMatchObject({
      id: "sync:pi_1:canceled",
      type: "sync.payment_intent.canceled",
      created: "2027-01-15T09:00:00.000Z",
      status: "canceled",
    });
    expect(
      refundSnapshot(
        { id: "re_1", amount: 5, currency: "usd", status: "pending", payment_intent: "pi_1" } as Stripe.Refund,
        true,
        now,
      ),
    ).toMatchObject({ id: "sync:re_1:pending", livemode: true, object: "refund", refund_status: "pending" });
  });
});

describe("refundNeedsLookup (audit MAK-019)", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");

  it("does not look up a refund Stripe still remembers", () => {
    expect(refundNeedsLookup("2026-12-26T00:00:00Z", now)).toBe(false);
  });

  it("looks up a refund older than 23 hours, whatever its attempt count", () => {
    // "Try again" resets attempts to 0; the lookup must still happen.
    expect(refundNeedsLookup("2026-12-25T12:59:00Z", now)).toBe(true);
  });

  it("looks up when the age cannot be read", () => {
    expect(refundNeedsLookup("not a date", now)).toBe(true);
  });
});
