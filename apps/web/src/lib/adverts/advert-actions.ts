"use server";

import { randomUUID } from "node:crypto";
import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { ImageRejected, processAdvertImage } from "@/lib/admin/image";
import { removePictures } from "@/lib/admin/pictures";
import { loadAdverts } from "./adverts-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Advert writes (ADR-136). The database checks who may change an advert on its page and every
 * value; these shape the request and turn its answer into a sentence. A picture is uploaded on
 * its own before the save, as two in one request could pass the 4.5 MB body limit.
 */

export interface AdvertActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The field a refusal is about, when the database names one. */
  readonly field?: string;
}

function refusal(message: string): AdvertActionResult {
  const [code, ...rest] = message.split(": ");
  let detail = rest.join(": ").trim();
  let field: string | undefined;
  const named = /^([a-z_]+): (.*)$/.exec(detail);
  if (named) {
    field = named[1];
    detail = named[2]!;
  }
  const sentence = detail ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}.` : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: sentence || "You don't have permission to do that." };
    case "MAKOLA_INVALID_INPUT":
      return { ok: false, error: sentence || "Check the details.", field };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: "It no longer exists. Reload the page." };
    default:
      reportUnexpected("adverts/advert-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function call(fn: string, args: Record<string, unknown>): Promise<AdvertActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc(fn as never, args as never);
  // Customer pages render per request, so the next visit shows the change.
  return error ? refusal(error.message) : { ok: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^adverts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const idOrNull = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const textOf = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const timeOf = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const sizeOf = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);

export interface UploadedPicture {
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

/** One picture, processed (re-encoded, metadata gone, kept whole) and stored under adverts/. */
export async function uploadAdvertPicture(
  form: FormData,
): Promise<{ readonly ok: true; readonly picture: UploadedPicture } | { readonly ok: false; readonly error: string }> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const file = form.get("picture");
  const screen = form.get("screen") === "phone" ? "phone" : "wide";
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a picture." };
  try {
    const image = await processAdvertImage(file, screen);
    const path = `adverts/${randomUUID()}.webp`;
    const { error } = await context.client.storage
      .from("product-images")
      .upload(path, image.data, { contentType: "image/webp", upsert: false });
    if (error)
      return {
        ok: false,
        error: "The picture could not be saved. Adverts need a manager with the authenticator code.",
      };
    return { ok: true, picture: { path, width: image.width, height: image.height } };
  } catch (error) {
    if (error instanceof ImageRejected) return { ok: false, error: error.message };
    throw error;
  }
}

/** Pictures uploaded for a save that did not happen do not stay behind; one in use is never removed. */
export async function discardAdvertPictures(paths: readonly string[]): Promise<void> {
  const own = paths.filter((p) => typeof p === "string" && PATH.test(p));
  if (own.length === 0) return;
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  await removePictures(context.client, own);
}

export interface AdvertInput {
  readonly id: string | null;
  readonly name: string;
  readonly style: "popup" | "flyer";
  readonly placement: "landing" | "kitchen" | "both";
  readonly altText: string;
  /** A new picture, "keep" for the one the advert has now, or null for none. */
  readonly wide: UploadedPicture | "keep" | null;
  readonly phone: UploadedPicture | "keep" | null;
  readonly linkKind: "none" | "dish" | "category" | "page" | "url";
  readonly linkOfferingId: string | null;
  readonly linkCategoryId: string | null;
  readonly linkPage: string | null;
  readonly linkUrl: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
}

const picture = (p: UploadedPicture | null) =>
  p && PATH.test(p.path) ? { path: p.path, width: sizeOf(p.width), height: sizeOf(p.height) } : null;

export async function saveAdvert(input: AdvertInput): Promise<AdvertActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const id = idOrNull(input.id);
  // Read here, never sent by the panel: one left open may name a picture that was replaced since.
  let now: { wide: UploadedPicture | null; phone: UploadedPicture | null } = { wide: null, phone: null };
  if (id) {
    const loaded = await loadAdverts(context.client);
    const advert = loaded.ok ? loaded.adverts.adverts.find((a) => a.id === id) : undefined;
    if (!advert) return refusal(loaded.ok ? "MAKOLA_NOT_FOUND" : "MAKOLA_FORBIDDEN");
    now = advert;
  }
  const wide = picture(input.wide === "keep" ? now.wide : input.wide);
  const phone = picture(input.phone === "keep" ? now.phone : input.phone);
  const kind = ["dish", "category", "page", "url"].includes(input.linkKind) ? input.linkKind : "none";
  const result = await call("save_advert", {
    p: {
      id,
      name: textOf(input.name, 60),
      style: input.style === "popup" ? "popup" : "flyer",
      placement: ["landing", "kitchen", "both"].includes(input.placement) ? input.placement : null,
      alt_text: textOf(input.altText, 250),
      wide_path: wide?.path ?? null,
      wide_width: wide?.width ?? null,
      wide_height: wide?.height ?? null,
      phone_path: phone?.path ?? null,
      phone_width: phone?.width ?? null,
      phone_height: phone?.height ?? null,
      link_kind: kind,
      link_offering_id: kind === "dish" ? idOrNull(input.linkOfferingId) : null,
      link_category_id: kind === "category" ? idOrNull(input.linkCategoryId) : null,
      link_page: kind === "page" ? textOf(input.linkPage, 10) || null : null,
      link_url: kind === "url" ? textOf(input.linkUrl, 500) || null : null,
      starts_at: timeOf(input.startsAt),
      ends_at: timeOf(input.endsAt),
      is_active: input.isActive === true,
    },
  });
  if (result.ok) {
    const used = [wide?.path, phone?.path];
    await removePictures(
      context.client,
      [now.wide?.path, now.phone?.path].filter((path) => !used.includes(path)),
    );
  }
  return result;
}

export async function setAdvertActive(id: string, active: boolean): Promise<AdvertActionResult> {
  if (!idOrNull(id)) return { ok: false, error: "Reload the page and try again." };
  return call("set_advert_active", { p_id: id, p_active: active === true });
}

export async function archiveAdvert(id: string): Promise<AdvertActionResult> {
  if (!idOrNull(id)) return { ok: false, error: "Reload the page and try again." };
  return call("archive_advert", { p_id: id });
}
