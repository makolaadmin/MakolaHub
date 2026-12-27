"use server";

import { adminDivision, refreshDivisions } from "./division-server";
import { reportUnexpected } from "@/lib/observability/report";

/** What stops a barcode from being saved, in the person's words. The database checks everything (0169). */
function friendly(message: string): string {
  switch (message.split(": ")[0]) {
    case "MAKOLA_FORBIDDEN":
      return "You don't have permission to change this product.";
    case "MAKOLA_INVALID_INPUT":
      return "A barcode is 8 to 14 digits.";
    case "MAKOLA_NOT_FOUND":
      return "This product no longer exists.";
    case "MAKOLA_CONFLICT":
      return "Someone else just changed its barcode. Look again.";
    case "MAKOLA_CODE_TAKEN":
      return "Another product already has that barcode.";
    default:
      reportUnexpected("admin/barcode-actions", message);
      return "Something went wrong. Please try again.";
  }
}

/** Gives a pack its barcode, or takes it away with null; `was` is the one the person saw. */
export async function setBarcode(input: {
  variantId: string;
  barcode: string | null;
  was: string | null;
}): Promise<{ readonly error?: string }> {
  const scope = await adminDivision("store");
  if ("error" in scope) return { error: scope.error };
  const { error } = await scope.client.rpc("set_barcode", {
    p: { variant_id: input.variantId, barcode: input.barcode, was: input.was },
  });
  if (error) return { error: friendly(error.message) };
  refreshDivisions();
  return {};
}
