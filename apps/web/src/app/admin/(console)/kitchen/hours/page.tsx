import type { Metadata } from "next";
import { HoursPage } from "../../_division/hours";

export const metadata: Metadata = { title: "Opening hours · Makola Admin" };

export default function Page() {
  return HoursPage({ division: "kitchen" });
}
