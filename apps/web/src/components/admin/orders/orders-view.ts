import type { Show } from "@/lib/admin/division";
import type { PaymentsAttention } from "@/lib/admin/orders";

/** The address of the list for a choice and a day; today and everything are left out. */
export function ordersPath(show: Show, date?: string | null): string {
  const query = new URLSearchParams();
  if (show !== "all") query.set("show", show);
  if (date) query.set("date", date);
  return query.size ? `/orders?${query}` : "/orders";
}

/**
 * The outlets' payment warnings as one list. An order with a Kitchen and a Store part has
 * the same refund or chargeback at both, so the first outlet that has the order lists it.
 */
export function mergeAttention(
  outlets: readonly PaymentsAttention[],
): Pick<PaymentsAttention, "items" | "job_stalled"> {
  const listed = new Set<string>();
  const items: PaymentsAttention["items"][number][] = [];
  for (const outlet of outlets) {
    items.push(...outlet.items.filter((item) => !listed.has(item.order_id)));
    for (const item of outlet.items) listed.add(item.order_id);
  }
  return { items, job_stalled: outlets.some((o) => o.job_stalled) };
}
