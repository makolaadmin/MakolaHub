import type { Metadata } from "next";
import { Reader } from "@/components/legal/Reader";
import { ReaderFrame } from "@/components/legal/ReaderFrame";
import { FAQ } from "@/content/faq";

export const metadata: Metadata = {
  title: "Frequently asked questions · Makola Marketplace",
  description: "Ordering, pickup, payment, refunds, allergies and opening hours at Makola Marketplace in Houston.",
};

export default function Page() {
  return (
    <ReaderFrame current="faq">
      <Reader title="FAQ" note={null} notice={null} searchLabel="Search the questions" sections={FAQ} />
    </ReaderFrame>
  );
}
