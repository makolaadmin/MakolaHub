import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "./auth-helpers";

/** A seed photo, 900 × 900: big enough for every place that takes a picture. */
export const PICTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../supabase/seed/images/product-images/products/00000000-0000-4000-8000-0000000b0004/00000000-0000-4000-8000-0000000a1004.webp",
);

/** Which of these pictures the storage still has (ADR-148). */
export async function storedPictures(paths: readonly string[]): Promise<string[]> {
  const { rows } = await sql(
    "select name from storage.objects where bucket_id = 'product-images' and name = any($1) order by name",
    [paths],
  );
  return rows.map((r) => r.name);
}
