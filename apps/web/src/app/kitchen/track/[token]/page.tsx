import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createEphemeralClient } from "@makola/auth/server";
import { isOrderToken, kitchenCollectionMinutes } from "@/lib/checkout/checkout";
import { OrderView, type CustomerOrder } from "@/components/checkout/OrderView";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

/**
 * The tracking link from the confirmation email (FR-C-31): works for guests on any
 * device. The token is a capability for this one order (only its SHA-256 is stored),
 * not a session; the page is never indexed and sends no referrer.
 */
export const metadata: Metadata = {
  title: "Track your order · Makola Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page(props: PageProps<"/kitchen/track/[token]">) {
  const [{ token }, params] = await Promise.all([props.params, props.searchParams]);
  if (!isOrderToken(token)) notFound();
  const { data } = await createEphemeralClient().rpc("get_order_by_token", { p_token: token });
  const order = (data as CustomerOrder | null) ?? null;
  if (!order) notFound();
  const cancel = params.cancel === "done" || params.cancel === "failed" ? params.cancel : null;
  return (
    <KitchenShell selected="orders" aside={false}>
      <OrderView
        order={order}
        cancelBy={{ token }}
        placed={false}
        cancelResult={cancel}
        collectionMinutes={await kitchenCollectionMinutes()}
      />
    </KitchenShell>
  );
}
