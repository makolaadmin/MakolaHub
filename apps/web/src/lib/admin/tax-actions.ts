"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { parsePercent } from "./tax";

/**
 * Admin → Business → Sales tax (migration 0060). The percent is read here, on the
 * server, and the database checks again: platform-wide platform.manage (the admin),
 * with two-step verification, a rate from 0% to 100% and the note. A new rate starts
 * now; the old one stays on record.
 */
export async function saveTaxRate(input: {
  categoryId: string;
  percent: string;
  confirmed: boolean;
  note: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (typeof input?.categoryId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.categoryId)) {
    return { ok: false, error: "Check the details." };
  }
  const { context } = await requireWorkspace("admin.platform");
  const bps = typeof input.percent === "string" ? parsePercent(input.percent.slice(0, 20)) : null;
  if (bps === null) return { ok: false, error: "Enter the rate as a percent from 0 to 100, for example 8.25." };
  const { error } = await context.client.rpc("set_tax_rate", {
    p_tax_category_id: input.categoryId,
    p_rate_bps: bps,
    p_confirmed: input.confirmed === true,
    p_note: typeof input.note === "string" ? input.note.slice(0, 300) : "",
  });
  revalidatePath("/kitchen/hours");
  if (!error) return { ok: true };
  switch (makolaErrorCode(error.message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED":
      return { ok: false, error: "Only the admin can change sales tax, signed in with two-step verification." };
    case "NOT_FOUND":
      return { ok: false, error: "That tax category no longer exists. Refresh the page." };
    case "INVALID_INPUT": {
      const t = error.message.split(": ").slice(1).join(": ");
      return { ok: false, error: t ? t[0]!.toUpperCase() + t.slice(1) + "." : "Check the details." };
    }
    default:
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}
