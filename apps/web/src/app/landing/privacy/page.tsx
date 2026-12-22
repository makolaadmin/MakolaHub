import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LEGAL } from "@/content/legal";

export const metadata: Metadata = {
  title: "Privacy notice · Makola Marketplace",
  // Kept out of search results while the owner's text is not in yet (content/legal.ts).
  robots: LEGAL.privacy.placeholder ? { index: false } : undefined,
};

export default function Page() {
  return <LegalPage document="privacy" />;
}
