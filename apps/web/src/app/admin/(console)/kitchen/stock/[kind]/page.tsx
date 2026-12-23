import type { Metadata } from "next";
import { StockActivityPage } from "../../../_division/stock-activity";

export const metadata: Metadata = { title: "Stock changes · Makola Admin" };

export default function Page({ params }: PageProps<"/admin/kitchen/stock/[kind]">) {
  return StockActivityPage({ division: "kitchen", params });
}
