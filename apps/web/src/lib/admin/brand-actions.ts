"use server";

import { randomUUID } from "node:crypto";
import { adminDivision, refreshDivisions, type AdminDivision } from "./division-server";
import { ImageRejected, processLogo } from "./image";
import { removePictures } from "./pictures";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Brand writes (ADR-150). The database checks the permissions (catalogue.edit;
 * catalogue.archive to delete) and every value.
 */

export interface BrandActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const GONE = { ok: false, error: "This brand no longer exists." } as const;

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ");
  const sentence = detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return detail.includes("catalogue.archive")
        ? "Deleting needs a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_INVALID_INPUT":
      return sentence || "Check the brand.";
    case "MAKOLA_NOT_FOUND":
      return GONE.error;
    case "MAKOLA_IN_USE":
      return sentence || "It is in use.";
    default:
      reportUnexpected("admin/brand-actions", message);
      return "Something went wrong. Please try again.";
  }
}

/** Shown or hidden, from the list's switch. */
export async function showBrand(
  division: string,
  input: { id: string; name: string; isVisible: boolean },
): Promise<BrandActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const { error } = await scope.client.rpc("save_brand", {
    p: { id: input.id, name: input.name, is_visible: input.isVisible },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  refreshDivisions();
  return { ok: true };
}

/** The logo is re-encoded here and stored in the division's brands folder (storage policy, 0167). */
async function saveLogo(scope: AdminDivision, brandId: string, file: File | null): Promise<string | null> {
  let uploaded: string | null = null;
  if (file) {
    try {
      const image = await processLogo(file);
      uploaded = `brands/${scope.divisionId}/${randomUUID()}.webp`;
      const { error } = await scope.client.storage
        .from("product-images")
        .upload(uploaded, image.data, { contentType: "image/webp", upsert: false });
      if (error) return "please try again.";
    } catch (error) {
      if (error instanceof ImageRejected) return error.message;
      throw error;
    }
  }
  const { data, error } = await scope.client.rpc("set_brand_image", {
    p_brand_id: brandId,
    // Generated types do not allow null here, though the function takes it to remove the logo.
    p_storage_path: uploaded as string,
  });
  // Whichever file is not in use now does not stay behind.
  await removePictures(scope.client, [error ? uploaded : data]);
  return error ? friendly(error.message) : null;
}

/** The brand panel's form: `id` for one that exists, `name`, `visible`, and a `logo` or `removeLogo`. */
export async function saveBrand(
  division: string,
  form: FormData,
): Promise<BrandActionResult & { readonly logoError?: string }> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const id = String(form.get("id") ?? "");
  if (id && !UUID.test(id)) return GONE;
  const { data, error } = await scope.client.rpc("save_brand", {
    p: {
      ...(id ? { id } : { division_id: scope.divisionId }),
      name: String(form.get("name") ?? "").slice(0, 80),
      is_visible: form.get("visible") === "1",
    },
  });
  if (error) return { ok: false, error: friendly(error.message) };
  const logo = form.get("logo");
  const file = logo instanceof File && logo.size > 0 ? logo : null;
  // The brand is saved from here on, so a refused logo is said beside it, not as a refused save.
  const logoError = file || form.get("removeLogo") === "1" ? await saveLogo(scope, String(data), file) : null;
  refreshDivisions();
  return logoError ? { ok: true, logoError } : { ok: true };
}

/** Deletes a brand no product has, and its logo. */
export async function deleteBrand(division: string, id: string): Promise<BrandActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const { data, error } = await scope.client.rpc("delete_brand", { p_brand_id: id });
  if (error) return { ok: false, error: friendly(error.message) };
  await removePictures(scope.client, [data]);
  refreshDivisions();
  return { ok: true };
}
