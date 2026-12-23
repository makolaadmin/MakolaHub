import type { Metadata } from "next";
import { CheckoutPage } from "@/components/checkout/CheckoutPage";
import { OrderShell } from "../_components/OrderShell";

export const metadata: Metadata = {
  title: "Checkout · Makola Marketplace",
  robots: { index: false },
};

/** The one checkout (roadmap M5.3): reads the cart cookie and the session, so it is never cached. */
export default function Page() {
  return (
    <OrderShell next="/checkout">
      <CheckoutPage />
    </OrderShell>
  );
}
