import type { Metadata } from "next";
import { StockPage } from "../../_division/stock";

export const metadata: Metadata = { title: "Stock levels · Makola Admin" };

export default function Page() {
  return StockPage({ division: "kitchen" });
}
