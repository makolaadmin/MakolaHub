import type { Metadata } from "next";
import { CustomerScreen } from "@/components/pos/CustomerScreen";

export const metadata: Metadata = { title: "Makola" };

/**
 * The monitor that faces the customer (ADR-111). It needs no sign-in and holds nothing: the till,
 * a window of the same browser, tells it what to show. Alone, it is a welcome.
 */
export default function CustomerScreenPage() {
  return <CustomerScreen />;
}
