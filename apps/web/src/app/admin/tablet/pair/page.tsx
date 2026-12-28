import type { Metadata } from "next";
import { PairForm } from "@/components/tablet/PairForm";

export const metadata: Metadata = { title: "Pair this tablet · Makola", referrer: "no-referrer" };

/** Pairing the stock tablet with the one-time code from Admin → Devices (ADR-156). */
export default function PairPage() {
  return <PairForm />;
}
