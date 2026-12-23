import type { Metadata } from "next";
import { OrderPage } from "../../../_division/order";

export const metadata: Metadata = { title: "Order · Makola Admin" };

export default function Page({ params }: PageProps<"/admin/store/orders/[groupId]">) {
  return OrderPage({ division: "store", params });
}
