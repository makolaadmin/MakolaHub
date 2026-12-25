import "server-only";
import sharp, { type Metadata } from "sharp";
import { ImageRejected, MAX_UPLOAD_BYTES } from "./image";

/**
 * Papers of an asset (ADR-108): a receipt, an invoice, a warranty or a manual, as a PDF or a
 * photo of the page. A PDF is kept as sent once its first bytes say it is one; a photo goes
 * through the same intake as product photos (decoded, turned upright, metadata stripped,
 * re-encoded to WebP), larger, so the small print stays readable.
 */

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_EDGE = 2400;
const MIN_EDGE = 200;

export interface ProcessedPaper {
  readonly data: Buffer;
  readonly extension: "pdf" | "webp";
  readonly contentType: "application/pdf" | "image/webp";
}

export async function processPaper(file: File): Promise<ProcessedPaper> {
  if (file.size === 0) throw new ImageRejected("The file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageRejected("Files can be up to 4 MB.");
  const input = Buffer.from(await file.arrayBuffer());

  // The bytes decide, not the name or the browser's claim.
  if (input.subarray(0, 5).toString("latin1") === "%PDF-") {
    return { data: input, extension: "pdf", contentType: "application/pdf" };
  }
  if (file.type && !IMAGE_TYPES.has(file.type) && file.type !== "application/pdf") {
    throw new ImageRejected("Use a PDF, or a JPG, PNG or WebP photo.");
  }
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw new ImageRejected("Use a PDF, or a JPG, PNG or WebP photo.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new ImageRejected("Use a PDF, or a JPG, PNG or WebP photo.");
  }
  if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_EDGE) {
    throw new ImageRejected("That photo is too small to read.");
  }
  const data = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();
  return { data, extension: "webp", contentType: "image/webp" };
}
