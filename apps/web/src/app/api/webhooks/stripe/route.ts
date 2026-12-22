import { applyPaymentEvent } from "@makola/database/admin";
import { isLiveMode, runPaymentSweep, stripeConfig, verifyWebhook } from "@/lib/payments/stripe";
import { translateStripeEvent } from "@/lib/payments/stripe-events";

/**
 * Stripe's notifications (ADR-074; SECURITY §6 "Webhooks"). Server to server: the
 * signature on the raw body is the authentication, not an origin or a cookie. Each
 * event goes to one database function that applies it exactly once; a failure
 * answers 500 so Stripe sends it again, and a replay changes nothing.
 */
const MAX_BODY = 256 * 1024;

export async function POST(request: Request): Promise<Response> {
  if (!stripeConfig().configured) return Response.json({ error: "payments are not configured" }, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return Response.json({ error: "missing signature" }, { status: 400 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
    return Response.json({ error: "too large" }, { status: 413 });
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "too large" }, { status: 413 });

  let event;
  try {
    event = verifyWebhook(raw, signature);
  } catch {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }
  // Test and live are never mixed: each mode has its own endpoint and keys.
  if (event.livemode !== isLiveMode()) return Response.json({ error: "wrong mode" }, { status: 400 });

  let outcome;
  try {
    outcome = await applyPaymentEvent(translateStripeEvent(event));
  } catch (error) {
    console.error("stripe webhook", event.id, error instanceof Error ? error.message : error);
    return Response.json({ error: "not applied" }, { status: 500 });
  }
  // A late payment's refund is queued already; send it now rather than in a minute.
  if (outcome.outcome === "refund_required") {
    await runPaymentSweep().catch((error: unknown) =>
      console.error("stripe webhook: refund", error instanceof Error ? error.message : error),
    );
  }
  return Response.json({ received: true, outcome: outcome.outcome });
}
