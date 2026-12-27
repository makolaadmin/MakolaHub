import type { ApiClient } from "@makola/auth/server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Removes the files of pictures that were replaced, removed or never saved (ADR-148). The
 * storage lets a file go only when no product, category, brand, banner or advert uses it (0163), so
 * asking for one still in use does nothing. A file left behind is only storage: what the
 * person did has been saved, so a failure is reported and never shown.
 */
export async function removePictures(client: ApiClient, paths: readonly (string | null | undefined)[]): Promise<void> {
  const files = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (files.length === 0) return;
  try {
    const { error } = await client.storage.from("product-images").remove(files);
    if (error) reportUnexpected("admin/pictures", error.message);
  } catch (error) {
    reportUnexpected("admin/pictures", error instanceof Error ? error.message : "remove failed");
  }
}
