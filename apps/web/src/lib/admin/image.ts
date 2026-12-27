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

/** The file as a picture we take: its decoded format, not the browser's claim, decides (magic bytes). */
async function read(file: File): Promise<{ input: Buffer; meta: Metadata }> {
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
  return { input, meta };
}

export async function processProductImage(file: File): Promise<ProcessedImage> {
  const { input, meta } = await read(file);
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
  const { input, meta } = await read(file);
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

/**
 * An advert picture (ADR-136): the same intake, kept whole (never cropped), at most 1600px
 * wide for wide screens or 1080px for phones, and never taller than 2000px.
 */
export async function processAdvertImage(file: File, screen: "wide" | "phone"): Promise<ProcessedImage> {
  const { input, meta } = await read(file);
  const min = screen === "wide" ? 600 : 320;
  if (!meta.width || !meta.height || Math.max(meta.width, meta.height) < min) {
    throw new ImageRejected(`Advert pictures need to be at least ${min}px wide or tall.`);
  }

  const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: screen === "wide" ? 1600 : 1080, height: 2000, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * A photo of the landing page (ADR-149): the same intake, kept whole, as the page crops it to its
 * frame. The top of the page fills the screen, so that one is larger.
 */
export async function processLandingImage(file: File, place: "top" | "part"): Promise<ProcessedImage> {
  const { input, meta } = await read(file);
  const top = place === "top";
  if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_EDGE) {
    throw new ImageRejected(`Photos need to be at least ${MIN_EDGE}px on each side.`);
  }
  if (top && Math.max(meta.width, meta.height) < 1000) {
    throw new ImageRejected("The photo at the top fills the screen: it needs to be at least 1000px wide.");
  }

  const edge = top ? 2000 : 1400;
  const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
    .webp({ quality: top ? 78 : 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * A brand's logo (ADR-150): the same intake, kept whole and see-through where it was. Logos are
 * often wide and short, so only the longer side has a least size.
 */
export async function processLogo(file: File): Promise<ProcessedImage> {
  const { input, meta } = await read(file);
  if (!meta.width || !meta.height || Math.max(meta.width, meta.height) < 200) {
    throw new ImageRejected("Logos need to be at least 200px wide or tall.");
  }

  const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** A code smaller than this has dots too fine to scan from a monitor. */
const MIN_CODE = 200;

/**
 * The shop's payment code (ADR-111): the plain border is cut off, and it is kept without loss, as
 * a small PNG. A code is square, so a whole screenshot of the bank's app is refused.
 */
export async function processPayCode(file: File): Promise<Buffer> {
  const { input } = await read(file);
  const code = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .flatten({ background: "white" })
    .trim({ threshold: 40 })
    .png()
    .toBuffer({ resolveWithObject: true })
    // Nothing is left of a picture in one colour.
    .catch(() => null);
  const { width = 0, height = 0 } = code?.info ?? {};
  if (!code || Math.max(width, height) > 1.15 * Math.min(width, height)) {
    throw new ImageRejected("Crop the picture to the square code alone.");
  }
  if (Math.min(width, height) < MIN_CODE) {
    throw new ImageRejected(`The code needs to be at least ${MIN_CODE}px on each side.`);
  }
  return sharp(code.data)
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .png({ palette: true, colours: 64, dither: 0, compressionLevel: 9 })
    .toBuffer();
}
