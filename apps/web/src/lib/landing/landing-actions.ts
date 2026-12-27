"use server";

import { randomUUID } from "node:crypto";
import { requireWorkspace } from "@/lib/auth/staff";
import { ImageRejected, processLandingImage } from "@/lib/admin/image";
import { removePictures } from "@/lib/admin/pictures";
import { reportUnexpected } from "@/lib/observability/report";
import { isSectionKey, type LandingSections, type SectionKey } from "./landing";

/**
 * Landing page writes (ADR-149): the admin only, with the authenticator code. The database
 * checks every field again (0164); these turn its answer into a sentence. A picture is uploaded
 * on its own before the save, as several in one request could pass the 4.5 MB body limit.
 */

export type LandingSaveResult =
  { readonly ok: true; readonly version: number } | { readonly ok: false; readonly error: string };

function refusal(message: string): LandingSaveResult {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ").trim();
  const sentence = detail && `${detail.charAt(0).toUpperCase()}${detail.slice(1)}.`;
  switch (code) {
    case "MAKOLA_STALE":
      return { ok: false, error: "Someone else changed this part. Reload the page and try again." };
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: sentence || "You don't have permission to do that." };
    case "MAKOLA_INVALID_INPUT":
      return { ok: false, error: sentence || "Check the details." };
    default:
      reportUnexpected("landing/landing-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const PATH = /^landing\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

/** One photo, processed (re-encoded, metadata gone) and stored under landing/. */
export async function uploadLandingPicture(
  form: FormData,
): Promise<{ readonly ok: true; readonly path: string } | { readonly ok: false; readonly error: string }> {
  const { context } = await requireWorkspace("admin.platform");
  const file = form.get("picture");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo." };
  try {
    const image = await processLandingImage(file, form.get("place") === "top" ? "top" : "part");
    const path = `landing/${randomUUID()}.webp`;
    const { error } = await context.client.storage
      .from("product-images")
      .upload(path, image.data, { contentType: "image/webp", upsert: false });
    if (error) return { ok: false, error: "The photo could not be saved. Please try again." };
    return { ok: true, path };
  } catch (error) {
    if (error instanceof ImageRejected) return { ok: false, error: error.message };
    throw error;
  }
}

/** Photos uploaded for a save that did not happen do not stay behind; one in use is never removed. */
export async function discardLandingPictures(paths: readonly string[]): Promise<void> {
  const { context } = await requireWorkspace("admin.platform");
  await removePictures(
    context.client,
    paths.filter((p) => typeof p === "string" && PATH.test(p)),
  );
}

/** Saves one part. `version` is the one the person saw: a part changed since is refused. */
export async function saveLandingSection<K extends SectionKey>(
  key: K,
  content: LandingSections[K],
  version: number,
): Promise<LandingSaveResult> {
  const { context } = await requireWorkspace("admin.platform");
  if (!isSectionKey(key) || !Number.isSafeInteger(version)) {
    return { ok: false, error: "Reload the page and try again." };
  }
  const { data, error } = await context.client.rpc("save_landing_section", {
    p_key: key,
    p_content: content as never,
    p_version: version,
  });
  if (error) return refusal(error.message);
  const saved = data as unknown as { version: number; removed: string[] };
  await removePictures(context.client, saved.removed);
  // Customer pages render per request, so the next visit shows the change.
  return { ok: true, version: saved.version };
}
