"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { refreshDivisions } from "./division-server";
import { parsePercent } from "./tax";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Settings → Sales tax (migrations 0060 and 0087). The percent is read here, on the
 * server, and the database checks again: platform-wide platform.manage (the admin), with
 * two-step verification, a rate from 0% to 100%, the names and the note. A new rate starts
 * now; the old one stays on record. A deleted category is archived, and its products move
 * to the category chosen, in one transaction.
 */

type Result = { ok: boolean; error?: string };

const UUID = /^[0-9a-f-]{36}$/i;

function refused(message: string): Result {
  const owner = notOwnerMessage(message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED":
      return { ok: false, error: "Only the admin can change sales tax, signed in with two-step verification." };
    case "NOT_FOUND":
      return { ok: false, error: "That tax category no longer exists. Refresh the page." };
    case "INVALID_INPUT": {
      const t = message.split(": ").slice(1).join(": ");
      return { ok: false, error: t ? t[0]!.toUpperCase() + t.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/tax-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

const PERCENT_PROBLEM = "Enter the rate as a percent from 0 to 100, for example 8.25.";

export async function saveTaxRate(input: {
  categoryId: string;
  percent: string;
  confirmed: boolean;
  note: string;
}): Promise<Result> {
  if (typeof input?.categoryId !== "string" || !UUID.test(input.categoryId)) {
    return { ok: false, error: "Check the details." };
  }
  const { context } = await requireWorkspace("admin.platform");
  const bps = typeof input.percent === "string" ? parsePercent(input.percent.slice(0, 20)) : null;
  if (bps === null) return { ok: false, error: PERCENT_PROBLEM };
  const { error } = await context.client.rpc("set_tax_rate", {
    p_tax_category_id: input.categoryId,
    p_rate_bps: bps,
    p_confirmed: input.confirmed === true,
    p_note: text(input.note, 300),
  });
  revalidatePath("/kitchen/hours");
  return error ? refused(error.message) : { ok: true };
}

/** A new name or description; the code, and so every report line, stays. */
export async function renameTaxCategory(input: {
  categoryId: string;
  name: string;
  description: string;
}): Promise<Result> {
  if (typeof input?.categoryId !== "string" || !UUID.test(input.categoryId)) {
    return { ok: false, error: "Check the details." };
  }
  const { context } = await requireWorkspace("admin.platform");
  const { error } = await context.client.rpc("rename_tax_category", {
    p_tax_category_id: input.categoryId,
    p_name: text(input.name, 80),
    p_description: text(input.description, 300),
  });
  revalidatePath("/kitchen/hours");
  if (!error) refreshDivisions();
  return error ? refused(error.message) : { ok: true };
}

export async function createTaxCategory(input: {
  name: string;
  description: string;
  percent: string;
  confirmed: boolean;
  note: string;
}): Promise<Result> {
  const { context } = await requireWorkspace("admin.platform");
  const bps = typeof input?.percent === "string" ? parsePercent(input.percent.slice(0, 20)) : null;
  if (bps === null) return { ok: false, error: PERCENT_PROBLEM };
  const { error } = await context.client.rpc("create_tax_category", {
    p_name: text(input.name, 80),
    p_description: text(input.description, 300),
    p_rate_bps: bps,
    p_confirmed: input.confirmed === true,
    p_note: text(input.note, 300),
  });
  revalidatePath("/kitchen/hours");
  if (!error) refreshDivisions();
  return error ? refused(error.message) : { ok: true };
}

/** Deletes a category; the products that use it move to `moveTo` first. */
export async function deleteTaxCategory(input: { categoryId: string; moveTo: string | null }): Promise<Result> {
  if (
    typeof input?.categoryId !== "string" ||
    !UUID.test(input.categoryId) ||
    (input.moveTo !== null && (typeof input.moveTo !== "string" || !UUID.test(input.moveTo)))
  ) {
    return { ok: false, error: "Check the details." };
  }
  const { context } = await requireWorkspace("admin.platform");
  const { error } = await context.client.rpc("delete_tax_category", {
    p_tax_category_id: input.categoryId,
    // The generated type has no null; the database takes one when no product uses the category.
    p_move_to: input.moveTo as string,
  });
  revalidatePath("/kitchen/hours");
  if (!error) refreshDivisions();
  return error ? refused(error.message) : { ok: true };
}
