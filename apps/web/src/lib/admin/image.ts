import "server-only";
import sharp, { type Metadata } from "sharp";

/**
 * Product photo intake (FR-M-07, SECURITY §7). The browser's file is never stored
 * as sent: it is decoded, checked, auto-rotated, resized, stripped of metadata
 * (EXIF, GPS) and re-encoded to WebP. Anything sharp cannot decode is refused.
 */

// SECURITY §7: 4 MB, under the hosting body limit of 4.5 MB.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_EDGE = 1200;
const MIN_EDGE = 300;

export interface ProcessedImage {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

export class ImageRejected extends Error {}

export async function processProductImage(file: File): Promise<ProcessedImage> {
  if (file.size === 0) throw new ImageRejected("The photo is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageRejected("Photos can be up to 4 MB.");
  if (file.type && !ACCEPTED.has(file.type)) throw new ImageRejected("Use a JPG, PNG or WebP photo.");

  const input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw new ImageRejected("That file is not a photo we can read.");
  }
  // The decoded format, not the browser's claim, decides (magic bytes).
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new ImageRejected("Use a JPG, PNG or WebP photo.");
  }
  if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_EDGE) {
    throw new ImageRejected(`Photos need to be at least ${MIN_EDGE}px on each side.`);
  }

  const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * A menu banner photo (ADR-079): the same intake as a product photo, cropped to the
 * banner's 16:5 shape at 1600×500 around its most interesting part.
 */
export async function processBannerImage(file: File): Promise<ProcessedImage> {
  if (file.size === 0) throw new ImageRejected("The photo is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageRejected("Photos can be up to 4 MB.");
  if (file.type && !ACCEPTED.has(file.type)) throw new ImageRejected("Use a JPG, PNG or WebP photo.");

  const input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw new ImageRejected("That file is not a photo we can read.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new ImageRejected("Use a JPG, PNG or WebP photo.");
  }
  if (!meta.width || !meta.height || meta.width < 800 || meta.height < 250) {
    throw new ImageRejected("Banner photos need to be at least 800 × 250 px.");
  }

  const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: 1600, height: 500, fit: "cover", position: sharp.strategy.attention })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
