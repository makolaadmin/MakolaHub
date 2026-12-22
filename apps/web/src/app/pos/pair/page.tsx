import type { Metadata } from "next";
import { PosPairForm } from "@/components/pos/PosTill";

export const metadata: Metadata = { title: "Pair this till · Makola POS", referrer: "no-referrer" };

/** Pairing a till with the one-time code from Admin → Devices (ADR-031, LOCAL_HARDWARE §5.2). */
export default function PairTillPage() {
  return <PosPairForm />;
}
