import type { Metadata } from "next";
import { BusinessPage } from "../../_division/business";

export const metadata: Metadata = { title: "Business · Makola Admin" };

export default function Page() {
  return BusinessPage({ division: "kitchen" });
}
