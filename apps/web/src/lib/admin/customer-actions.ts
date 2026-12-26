"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import { isEmail, normalizePhone } from "@/lib/checkout/contact";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Customers changes (M3.2, ADR-072): blocking online orders and staff notes.
 * The database checks every call again: customers.manage, with two-step verification.
 */

export interface CustomerActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

const FORBIDDEN =
  "Only a manager can change customers, signed in with two-step verification. Sign out and back in if you just set it up.";

function friendly(message: string): CustomerActionResult {
  const owner = notOwnerMessage(message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED":
      return { ok: false, error: FORBIDDEN };
    case "NOT_FOUND":
      return { ok: false, error: "That customer or note no longer exists. Refresh the page." };
    case "INVALID_INPUT": {
      const text = message.split(": ").slice(1).join(": ");
      return { ok: false, error: text ? text[0]!.toUpperCase() + text.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/customer-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const isId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

async function rpc(fn: string, args: Record<string, unknown>, customerId: string): Promise<CustomerActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc(fn as never, args as never);
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
  return error ? friendly(error.message) : { ok: true };
}

/** Stops online orders (account and guest checkout with the same email); the till still serves them. */
export async function blockCustomer(customerId: string, reason: string) {
  if (!isId(customerId)) return { ok: false, error: "Check the details." };
  return rpc("block_customer", { p_customer_id: customerId, p_reason: String(reason ?? "").slice(0, 300) }, customerId);
}

export async function unblockCustomer(customerId: string) {
  if (!isId(customerId)) return { ok: false, error: "Check the details." };
  return rpc("unblock_customer", { p_customer_id: customerId }, customerId);
}

/**
 * Corrects a customer's name and phone, and a guest's or till customer's email (0049).
 * An account's email is its sign-in address: only the customer changes it.
 */
export async function updateCustomerContact(
  customerId: string,
  contact: { name: string; phone: string; email: string },
): Promise<CustomerActionResult> {
  if (!isId(customerId)) return { ok: false, error: "Check the details." };
  const name = String(contact.name ?? "")
    .trim()
    .slice(0, 120);
  const phoneInput = String(contact.phone ?? "")
    .trim()
    .slice(0, 30);
  const email = String(contact.email ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
  if (!name) return { ok: false, error: "Enter a name." };
  const phone = phoneInput ? normalizePhone(phoneInput) : null;
  if (phoneInput && !phone) return { ok: false, error: "Enter a valid phone number." };
  if (email && !isEmail(email)) return { ok: false, error: "Enter a valid email address." };
  return rpc(
    "update_customer_contact",
    { p_customer_id: customerId, p_full_name: name, p_phone: phone ?? "", p_email: email },
    customerId,
  );
}

export async function addCustomerNote(customerId: string, body: string) {
  if (!isId(customerId)) return { ok: false, error: "Check the details." };
  return rpc("add_customer_note", { p_customer_id: customerId, p_body: String(body ?? "").slice(0, 500) }, customerId);
}

export async function deleteCustomerNote(customerId: string, noteId: string) {
  if (!isId(customerId) || !isId(noteId)) return { ok: false, error: "Check the details." };
  return rpc("delete_customer_note", { p_note_id: noteId }, customerId);
}
