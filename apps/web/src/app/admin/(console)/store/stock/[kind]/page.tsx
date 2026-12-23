import type { Metadata } from "next";
import { StockActivityPage } from "../../../_division/stock-activity";

export const metadata: Metadata = { title: "Stock changes · Makola Admin" };

export default function Page({ params }: PageProps<"/admin/store/stock/[kind]">) {
  return StockActivityPage({ division: "store", params });
}
