import type { Metadata } from "next";
import { OrderingPage } from "../../_division/ordering";

export const metadata: Metadata = { title: "Ordering · Makola Admin" };

export default function Page() {
  return OrderingPage({ division: "kitchen" });
}
