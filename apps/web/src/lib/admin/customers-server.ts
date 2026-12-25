import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { CUSTOMERS_PER_PAGE, type CustomerDetail, type CustomerList, type CustomerType } from "./customers";

/**
 * Admin → Customers reads (M3.2, ADR-072). The database decides: customers.view at
 * any outlet lists every customer; order history is only the caller's outlets'.
 */

export async function listCustomers(
  client: StaffContext["client"],
  query: string,
  blockedOnly: boolean,
  page: number,
  type: CustomerType | null = null,
): Promise<CustomerList | null> {
  const { data, error } = await client.rpc("staff_customers", {
    p_query: query,
    p_blocked_only: blockedOnly,
    p_offset: (page - 1) * CUSTOMERS_PER_PAGE,
    p_kind: type ?? undefined,
  });
  return error ? null : (data as unknown as CustomerList);
}

/** The time zone of the caller's first location, for dates on the customer pages. */
export async function staffTimeZone(
  client: StaffContext["client"],
  instances: readonly { location_id: string | null }[],
): Promise<string> {
  const ids = instances.map((i) => i.location_id).filter((id): id is string => Boolean(id));
  let query = client.schema("public").from("locations").select("timezone").eq("is_active", true);
  if (ids.length) query = query.in("id", ids);
  const { data } = await query.order("id").limit(1).maybeSingle();
  return data?.timezone ?? "UTC";
}

/** The customer, `{ mergedInto }` for a guest record that joined an account, or null. */
export async function getCustomer(
  client: StaffContext["client"],
  id: string,
): Promise<CustomerDetail | { mergedInto: string } | null> {
  const { data, error } = await client.rpc("staff_customer", { p_customer_id: id });
  if (error || !data) return null;
  const merged = (data as { merged_into?: string }).merged_into;
  return merged ? { mergedInto: merged } : (data as unknown as CustomerDetail);
}
