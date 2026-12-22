import type { Metadata } from "next";
import { ComingSoon } from "@/components/storefront/ComingSoon";

export const metadata: Metadata = { title: "Makola Groceries · Coming soon" };

/** Groceries is not open yet (owner request, 2026-12-21): store. shows a Coming soon page. */
export default function Page() {
  return <ComingSoon />;
}
