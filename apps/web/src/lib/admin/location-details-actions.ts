"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import type { DetailsPayload } from "./location-details";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Settings (ADR-075, ADR-107), the admin's page. The database checks again: settings.edit at every
 * outlet of the location, with two-step verification, and every field.
 */
export async function saveLocationDetails(
  outletId: string,
  d: DetailsPayload,
): Promise<{ ok: boolean; error?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(outletId)) return { ok: false, error: "Check the details." };
  const { context } = await requireWorkspace("admin.platform");
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);
  const { error } = await context.client.rpc("save_location_details", {
    p_division_location_id: outletId,
    p_details: {
      phone_e164: text(d.phone_e164, 16),
      contact_email: text(d.contact_email, 254),
      address_line1: text(d.address_line1, 120),
      address_line2: text(d.address_line2, 120),
      city: text(d.city, 80),
      region: text(d.region, 2),
      postal_code: text(d.postal_code, 10),
      timezone: text(d.timezone, 40),
    },
  });
  revalidatePath("/admin", "layout");
  if (!error) return { ok: true };
  const owner = notOwnerMessage(error.message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(error.message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED":
      return {
        ok: false,
        error: "Only the admin can change the business details, signed in with two-step verification.",
      };
    case "INVALID_INPUT": {
      const t = error.message.split(": ").slice(1).join(": ");
      return { ok: false, error: t ? t[0]!.toUpperCase() + t.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/location-details-actions", error.message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}
