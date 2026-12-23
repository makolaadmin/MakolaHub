import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { TaxRates } from "./tax";

/** The location's tax categories and rates, or null unless the caller is the admin (0060). */
export async function getTaxRates(client: StaffContext["client"]): Promise<TaxRates | null> {
  const { data, error } = await client.rpc("tax_rates_admin");
  return error || !data ? null : (data as unknown as TaxRates);
}
