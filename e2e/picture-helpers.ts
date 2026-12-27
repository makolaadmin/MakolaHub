import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { sql } from "./auth-helpers";

/** A seed photo, 900 × 900: big enough for every place that takes a picture. */
export const PICTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../supabase/seed/images/product-images/products/00000000-0000-4000-8000-0000000b0004/00000000-0000-4000-8000-0000000a1004.webp",
);

/** One of the site's own photos, wide enough to fill the top of the landing page. */
export const LARGE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../apps/web/public/media/landing/cat3.jpg",
);

/** A photo as a phone takes it: 12 megapixels, and more than a save may weigh. Any open page draws it. */
export async function phonePhoto(page: Page, name = "phone.jpg") {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext("2d")!;
    for (let i = 0; i < 90_000; i++) {
      context.fillStyle = `hsl(${Math.random() * 360} 80% ${Math.random() * 100}%)`;
      context.fillRect(Math.random() * 4000, Math.random() * 3000, 30, 30);
    }
    return canvas.toDataURL("image/jpeg", 0.98).split(",")[1]!;
  });
  const buffer = Buffer.from(encoded, "base64");
  expect(buffer.length).toBeGreaterThan(4.5 * 1024 * 1024);
  return { name, mimeType: "image/jpeg", buffer };
}

/** Which of these pictures the storage still has (ADR-148). */
export async function storedPictures(paths: readonly string[]): Promise<string[]> {
  const { rows } = await sql(
    "select name from storage.objects where bucket_id = 'product-images' and name = any($1) order by name",
    [paths],
  );
  return rows.map((r) => r.name);
}
