import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import {
  toExpectedOrders,
  toOrder,
  toOrderPage,
  type ExpectedOrder,
  type OrderPage,
  type OrderQuery,
  type PurchaseOrder,
} from "./purchase-orders";
import type { StockOutlet } from "./stock";

type Client = StaffContext["client"];

/** api.purchase_orders: those of the person's own outlets, newest first. */
export async function loadOrders(client: Client, { q, status, show, page }: OrderQuery): Promise<OrderPage | null> {
  const { data, error } = await client.rpc("purchase_orders", {
    p: { show: status, page, ...(q ? { q } : {}), ...(show === "all" ? {} : { division: show }) },
  });
  return error ? null : toOrderPage(data as Record<string, unknown>);
}

export async function loadOrder(
  client: Client,
  id: string,
): Promise<{ ok: true; value: PurchaseOrder } | { ok: false; missing: boolean }> {
  const { data, error } = await client.rpc("purchase_order", { p_id: id });
  if (error) return { ok: false, missing: error.message.includes("MAKOLA_NOT_FOUND") };
  return { ok: true, value: toOrder(data as Record<string, unknown>) };
}

/** The orders still waited for at an outlet. Receiving works without them, so a failure is none. */
export async function loadExpectedOrders(client: Client, outlet: StockOutlet): Promise<ExpectedOrder[]> {
  const { data, error } = await client.rpc("expected_orders", { p_outlet_id: outlet.id });
  return error ? [] : toExpectedOrders(data, outlet.division);
}
