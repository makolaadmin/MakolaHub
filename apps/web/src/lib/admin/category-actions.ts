"use server";

import { randomUUID } from "node:crypto";
import { adminDivision, refreshDivisions } from "./division-server";
import { ImageRejected, processProductImage } from "./image";
import { removePictures } from "./pictures";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Category writes (ADR-068). The database checks the permissions (catalogue.edit;
 * catalogue.archive to archive or delete) and every value.
 */

export interface CategoryActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The saved category (save_category). */
  readonly id?: string;
}

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ");
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return detail.includes("catalogue.archive")
        ? "Archiving and deleting need a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_INVALID_INPUT":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "Check the category.";
    case "MAKOLA_NOT_FOUND":
      return "This category no longer exists.";
    case "MAKOLA_IN_USE":
      // The database says what still uses it and what to do instead (ADR-129).
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "It is in use.";
    default:
      reportUnexpected("admin/category-actions", message);
      return "Something went wrong. Please try again.";
  }
}

async function run(
  division: string,
  fn: string,
  args: (divisionId: string) => Record<string, unknown>,
): Promise<CategoryActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const { data, error } = await scope.client.rpc(fn as never, args(scope.divisionId) as never);
  if (error) return { ok: false, error: friendly(error.message) };
  // The menu's sidebar, the landing page's tiles and Admin read the categories.
  refreshDivisions();
  return typeof data === "string" ? { ok: true, id: data } : { ok: true };
}

export async function saveCategory(
  division: string,
  input: { id: string | null; name: string; icon: string | null; isVisible: boolean },
): Promise<CategoryActionResult> {
  return run(division, "save_category", (divisionId) => ({
    p: {
      ...(input.id ? { id: input.id } : { division_id: divisionId }),
      name: input.name.trim().slice(0, 60),
      icon: input.icon,
      is_visible: input.isVisible,
    },
  }));
}

export async function reorderCategories(division: string, ids: readonly string[]): Promise<CategoryActionResult> {
  return run(division, "reorder_categories", (divisionId) => ({
    p_division_id: divisionId,
    p_ids: [...ids].slice(0, 200),
  }));
}

export async function archiveCategory(division: string, id: string): Promise<CategoryActionResult> {
  return run(division, "archive_category", () => ({ p_category_id: id }));
}

/** Delete a category made by mistake (ADR-129): only one nothing has ever used. */
export async function deleteCategory(division: string, id: string): Promise<CategoryActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  // Read first: the row that names its photo goes with it.
  const { data } = await scope.client
    .schema("public")
    .from("categories")
    .select("image_path")
    .eq("id", id)
    .maybeSingle();
  const result = await run(division, "delete_category", () => ({ p_category_id: id }));
  if (result.ok) await removePictures(scope.client, [data?.image_path]);
  return result;
}

/**
 * A Store category's photo (ADR-101), from its form: `categoryId`, and a new
 * `photo` or `removePhoto`. The photo is processed here (re-encoded, metadata
 * stripped) and stored in the division's categories folder, which only staff with
 * catalogue.edit there may write (storage policy, 0091). The old file is deleted.
 */
export async function setCategoryPhoto(division: string, form: FormData): Promise<CategoryActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const categoryId = String(form.get("categoryId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(categoryId)) return { ok: false, error: "This category no longer exists." };
  const photo = form.get("photo");
  let uploaded: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    try {
      const image = await processProductImage(photo);
      uploaded = `categories/${scope.divisionId}/${randomUUID()}.webp`;
      const { error } = await scope.client.storage
        .from("product-images")
        .upload(uploaded, image.data, { contentType: "image/webp", upsert: false });
      if (error) return { ok: false, error: "The photo could not be saved. Please try again." };
    } catch (error) {
      if (error instanceof ImageRejected) return { ok: false, error: error.message };
      throw error;
    }
  } else if (form.get("removePhoto") !== "1") {
    return { ok: true };
  }
  const { data, error } = await scope.client.rpc("set_category_image", {
    p_category_id: categoryId,
    // Generated types do not allow null here, though the function takes it to remove the photo.
    p_storage_path: uploaded as string,
  });
  if (error) {
    // A photo nobody uses does not stay behind.
    await removePictures(scope.client, [uploaded]);
    return { ok: false, error: friendly(error.message) };
  }
  await removePictures(scope.client, [data]);
  refreshDivisions();
  return { ok: true };
}
