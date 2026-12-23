import { redirect } from "next/navigation";
import { ordersPath } from "@/components/admin/orders/orders-view";

/** Both divisions' orders are one list since ADR-093: old links still arrive, on this division's. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/orders">) {
  const { date } = await searchParams;
  redirect(ordersPath("kitchen", typeof date === "string" ? date : null));
}
