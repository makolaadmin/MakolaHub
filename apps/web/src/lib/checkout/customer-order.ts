import "server-only";
import { createEphemeralClient } from "@makola/auth/server";
import { getCustomer } from "@/lib/auth/customer";
import type { CustomerOrder } from "@/components/checkout/OrderView";
import { guestTokenFor } from "./checkout";

/**
 * An order as its customer sees it: the signed-in owner (api.my_order), or the
 * browser that placed a guest order (its token in the HttpOnly `mk-orders` cookie,
 * api.get_order_by_token). Anyone else gets null (FR-C-30, FR-C-32).
 */
export async function loadCustomerOrder(ref: string): Promise<CustomerOrder | null> {
  const customer = await getCustomer();
  let order: CustomerOrder | null = null;
  if (customer) {
    const { data } = await customer.client.rpc("my_order", { p_order_ref: ref });
    order = (data as CustomerOrder | null) ?? null;
  }
  if (!order) {
    const token = await guestTokenFor(ref);
    if (token) {
      const { data } = await createEphemeralClient().rpc("get_order_by_token", { p_token: token });
      order = (data as CustomerOrder | null) ?? null;
    }
  }
  return order && order.order_ref === ref ? order : null;
}
