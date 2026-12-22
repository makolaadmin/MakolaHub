import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCardPayment } from "@makola/database/admin";
import { isOrderRef, kitchenCollectionMinutes } from "@/lib/checkout/checkout";
import { loadCustomerOrder } from "@/lib/checkout/customer-order";
import { stripeConfig, syncPaymentIntent } from "@/lib/payments/stripe";
import { OrderView } from "@/components/checkout/OrderView";
import { KitchenShell } from "@/components/kitchen/KitchenShell";
import { safeDecode } from "@/lib/safe-decode";

export const metadata: Metadata = {
  title: "Your order · Makola Kitchen",
  robots: { index: false },
};

/**
 * Confirmation and tracking for the signed-in owner, or for the browser that
 * placed a guest order (its token is in the HttpOnly `mk-orders` cookie, never
 * in this URL). Anyone else gets a 404 (FR-C-30, FR-C-32).
 */
export default async function Page(props: PageProps<"/kitchen/orders/[ref]">) {
  const [{ ref: raw }, params] = await Promise.all([props.params, props.searchParams]);
  const ref = safeDecode(raw);
  if (!isOrderRef(ref)) notFound();

  let order = await loadCustomerOrder(ref);
  if (!order) notFound();

  // Back from the Pay page before Stripe's notification: ask Stripe directly, so a
  // paid order shows as paid at once (ADR-074; the same database function applies it).
  if (order.pay_online && order.payment?.status === "pending" && stripeConfig().configured) {
    try {
      const record = await getCardPayment(order.payment.id);
      if (record?.intent_id) {
        await syncPaymentIntent(record.intent_id);
        order = (await loadCustomerOrder(ref)) ?? order;
      }
    } catch (error) {
      console.error("order page: payment check", error instanceof Error ? error.message : error);
    }
  }

  const cancel = params.cancel === "done" || params.cancel === "failed" ? params.cancel : null;
  return (
    <KitchenShell selected="orders" aside={false}>
      <OrderView
        order={order}
        cancelBy={{ ref }}
        placed={params.placed === "1"}
        cancelResult={cancel}
        collectionMinutes={await kitchenCollectionMinutes()}
        payHref={`/orders/${encodeURIComponent(ref)}/pay`}
      />
    </KitchenShell>
  );
}
