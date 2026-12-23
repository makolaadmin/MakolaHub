import type { Metadata } from "next";
import { OrdersPage } from "../../_division/orders";

export const metadata: Metadata = { title: "Orders · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/kitchen/orders">) {
  return OrdersPage({ division: "kitchen", searchParams });
}
