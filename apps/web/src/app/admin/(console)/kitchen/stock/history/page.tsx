import type { Metadata } from "next";
import { StockHistoryPage } from "../../../_division/stock-history";

export const metadata: Metadata = { title: "Stock history · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/kitchen/stock/history">) {
  return StockHistoryPage({ division: "kitchen", searchParams });
}
