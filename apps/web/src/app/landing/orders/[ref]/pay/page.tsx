import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCardPayment } from "@makola/database/admin";
import { countedSize } from "@/lib/catalogue/pieces";
import { isOrderRef } from "@/lib/checkout/checkout";
import { loadCustomerOrder } from "@/lib/checkout/customer-order";
import { ensurePaymentIntent, stripeConfig } from "@/lib/payments/stripe";
import { PayView } from "@/components/checkout/PayView";
import { safeDecode } from "@/lib/safe-decode";
import { OrderShell } from "../../../_components/OrderShell";

export const metadata: Metadata = {
  title: "Pay · Makola Marketplace",
  robots: { index: false },
};

/**
 * Pay for a Pay now order (ADR-074, FR-C-21). Only its customer (account or the
 * browser that placed it) reaches it. The server makes or resumes the PaymentIntent
 * for the payment's database amount; the browser gets its client secret and the
 * publishable key, nothing else. Paid, cancelled or expired orders go to their page.
 */
export default async function Page(props: PageProps<"/landing/orders/[ref]/pay">) {
  const { ref: raw } = await props.params;
  const ref = safeDecode(raw);
  if (!isOrderRef(ref)) notFound();
  const order = await loadCustomerOrder(ref);
  if (!order) notFound();

  const orderUrl = `/orders/${encodeURIComponent(ref)}`;
  const config = stripeConfig();
  if (!order.pay_online || !order.payment || order.payment.status !== "pending" || !config.configured) {
    redirect(orderUrl);
  }
  const record = await getCardPayment(order.payment.id);
  if (!record) redirect(orderUrl);
  const intent = await ensurePaymentIntent(record);
  if (intent.kind === "settled") redirect(`${orderUrl}?placed=1`);
  if (intent.kind === "closed") redirect(orderUrl);

  const lines = order.groups.flatMap((g) =>
    g.items.map((item) => ({
      name: item.name,
      options: [
        countedSize(item.quantity, item.variant_name, item.pieces) ??
          (item.variant_name !== "Regular" ? item.variant_name : null),
        ...item.modifiers,
      ]
        .filter(Boolean)
        .join(" · "),
      quantity: Number(item.quantity),
      cents: item.line_subtotal_cents,
    })),
  );
  return (
    <OrderShell>
      <PayView
        orderRef={ref}
        displayNumber={order.display_number}
        publishableKey={config.publishableKey}
        clientSecret={intent.clientSecret}
        expiresAt={record.expires_at}
        timeZone={order.location.timezone}
        totals={{
          subtotalCents: order.subtotal_cents,
          discountCents: order.discount_cents,
          feeCents: order.fee_cents ?? 0,
          taxCents: order.tax_cents,
          totalCents: order.total_cents,
        }}
        lines={lines}
      />
    </OrderShell>
  );
}
