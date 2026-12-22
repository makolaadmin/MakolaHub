import type { Metadata } from "next";
import { CheckoutPage } from "@/components/checkout/CheckoutPage";

export const metadata: Metadata = {
  title: "Checkout · Makola Kitchen",
  robots: { index: false },
};

/** Kitchen checkout (roadmap M2.4): reads the cart cookie and the session, so it is never cached. */
export default function Page() {
  return <CheckoutPage />;
}
