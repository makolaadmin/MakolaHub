import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { WorkspaceKey } from "@makola/config";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import { toSupplier, toSupplierList, type SupplierChoice, type SupplierDetail, type SupplierList } from "./suppliers";

type Client = StaffContext["client"];
type Loaded<T> = { ok: true; value: T } | { ok: false; reason: "forbidden" | "not_found" | "failed" };

/** Suppliers open for those who work with stock in a division, or keep a location's assets (ADR-110). */
export const SUPPLIER_WORKSPACES: readonly WorkspaceKey[] = [...ADMIN_DIVISION_KEYS, "admin.assets"];

const reason = (message: string) =>
  message.includes("MAKOLA_FORBIDDEN") ? "forbidden" : message.includes("MAKOLA_NOT_FOUND") ? "not_found" : "failed";

export async function loadSuppliers(client: Client): Promise<Loaded<SupplierList>> {
  const { data, error } = await client.rpc("suppliers");
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toSupplierList(data as Record<string, unknown>) };
}

export async function loadSupplier(client: Client, id: string): Promise<Loaded<SupplierDetail>> {
  const { data, error } = await client.rpc("supplier", { p_id: id });
  if (error) return { ok: false, reason: reason(error.message) };
  return { ok: true, value: toSupplier(data as Record<string, unknown>) };
}

/** The suppliers in use, to choose from when stock comes in; none when they cannot be read. */
export async function supplierChoices(client: Client): Promise<SupplierChoice[]> {
  const loaded = await loadSuppliers(client);
  return loaded.ok ? loaded.value.suppliers.filter((s) => s.isActive).map(({ id, name }) => ({ id, name })) : [];
}
