import { timingSafeEqual } from "node:crypto";
import { runPaymentSweep, stripeConfig } from "@/lib/payments/stripe";

/**
 * The payments job (ADR-074, defect B). pg_cron calls this every minute through
 * pg_net when work is due (private.kick_payments_sweep), with the shared secret
 * from Vault; it is `PAYMENTS_SWEEP_SECRET` here. Anything else gets a 404.
 */
function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && a.length >= 16 && timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.PAYMENTS_SWEEP_SECRET ?? "";
  if (!sameSecret(request.headers.get("x-makola-cron") ?? "", expected)) {
    return new Response("Not found", { status: 404 });
  }
  if (!stripeConfig().configured) return Response.json({ error: "payments are not configured" }, { status: 503 });
  try {
    return Response.json(await runPaymentSweep());
  } catch (error) {
    console.error("payments sweep", error instanceof Error ? error.message : error);
    return Response.json({ error: "sweep failed" }, { status: 500 });
  }
}
