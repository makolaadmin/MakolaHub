"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/staff";
import { SUPPLIER_WORKSPACES } from "./suppliers-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Adding, changing and deleting a supplier (ADR-110, ADR-126). The database checks the permission (assets.edit or
 * inventory.receive) and every value; this only shapes the request and turns its answer into a
 * sentence, with the field it is about.
 */

export interface SupplierActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The field the refusal is about, as the form names it. */
  readonly field?: "name" | "email";
  readonly id?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

function refusal(message: string): SupplierActionResult {
  const [code, ...rest] = message.split(": ");
  const named = /^(name|email): (.+)$/.exec(rest.join(": ").trim());
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: "You don't have permission to change suppliers." };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: "It is no longer there. Reload the page." };
    case "MAKOLA_IN_USE":
      return {
        ok: false,
        error: "This supplier has deliveries, orders or items, so it is kept. Switch off In use instead.",
      };
    case "MAKOLA_INVALID_INPUT":
      return named
        ? {
            ok: false,
            field: named[1] as "name" | "email",
            error: `${named[2]!.charAt(0).toUpperCase()}${named[2]!.slice(1)}`,
          }
        : { ok: false, error: "Check the details." };
    default:
      reportUnexpected("admin/supplier-actions", message);
      return { ok: false, error: "Something went wrong. Nothing was saved. Try again." };
  }
}

export async function saveSupplier(input: {
  id?: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  accountNumber: string;
  notes: string;
  isActive: boolean;
}): Promise<SupplierActionResult> {
  if (input.id !== undefined && !UUID.test(input.id)) return { ok: false, error: "Reload the page and try again." };
  const { context } = await requireWorkspace(SUPPLIER_WORKSPACES);
  const { data, error } = await context.client.rpc("save_supplier", {
    p: {
      ...(input.id ? { id: input.id } : {}),
      name: text(input.name, 120),
      contact_name: text(input.contactName, 80),
      phone: text(input.phone, 40),
      email: text(input.email, 254),
      account_number: text(input.accountNumber, 60),
      notes: text(input.notes, 2000),
      is_active: input.isActive === true,
    },
  });
  if (error) return refusal(error.message);
  // The stock and asset pages offer suppliers to choose from.
  for (const path of ["/admin/suppliers", "/admin/stock", "/admin/assets", "/admin/maintenance"]) {
    revalidatePath(path, "layout");
  }
  return { ok: true, id: (data as { id: string }).id };
}

/**
 * Deletes a supplier nothing names yet: one added by mistake (ADR-126). The database refuses a
 * supplier any delivery, order, stock change, asset or service record names; that one is switched off.
 */
export async function deleteSupplier(id: string): Promise<SupplierActionResult> {
  if (!UUID.test(id)) return { ok: false, error: "Reload the page and try again." };
  const { context } = await requireWorkspace(SUPPLIER_WORKSPACES);
  const { error } = await context.client.rpc("delete_supplier", { p: { id } });
  if (error) return refusal(error.message);
  for (const path of ["/admin/suppliers", "/admin/stock", "/admin/assets", "/admin/maintenance"]) {
    revalidatePath(path, "layout");
  }
  return { ok: true, id };
}
