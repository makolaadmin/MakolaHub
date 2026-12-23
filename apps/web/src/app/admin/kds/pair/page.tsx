import "@makola/ui/tokens/pos.css";
import type { Metadata } from "next";
import { PairForm } from "@/components/kds/PairForm";

export const metadata: Metadata = { title: "Pair this screen · Makola", referrer: "no-referrer" };

/** Pairing a Kitchen or Store display with the one-time code from Admin → Devices (LOCAL_HARDWARE §5.2). */
export default function PairPage() {
  return <PairForm />;
}
