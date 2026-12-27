/**
 * Pictures made smaller in the browser before a save, so nobody has to: a Server Action takes
 * 4.5 MB, and one phone photo can be more. The server decodes, checks and converts each again
 * (lib/admin/image.ts, asset-files.ts).
 */

/** What the server refuses for one file (image.ts MAX_UPLOAD_BYTES). */
export const FILE_BYTES = 4 * 1024 * 1024;
/** What the pictures of one save may weigh; the rest of the 4.5 MB is for the form. */
export const SAVE_BYTES = 4.2 * 1024 * 1024;

/**
 * For each kind of picture, the longest edge worth sending, as the server makes it no larger,
 * and the side a long thin one must keep, or the server refuses it.
 */
const SIZES = {
  product: { edge: 1200, least: 300 },
  logo: { edge: 600, least: 1 },
  advert: { edge: 2000, least: 1 },
  /** Cropped to 1600 × 500. */
  banner: { edge: 2400, least: 500 },
  landingTop: { edge: 2000, least: 300 },
  landingPart: { edge: 1400, least: 300 },
  /** A photo of a paper: its small print stays readable. */
  paper: { edge: 2400, least: 200 },
  payCode: { edge: 1600, least: 1 },
} as const;
export type PictureKind = keyof typeof SIZES;

/** Tried in turn. The last is for a product with more than twenty photos. */
const QUALITIES = [0.9, 0.75, 0.6, 0.45] as const;

/** Said when `fitPhotos` gives nothing. */
export const PICTURE_UNREADABLE = "A picture could not be read. Use JPG, PNG or WebP.";

/** Why a paper cannot be sent: a PDF is never made smaller. */
export const paperProblem = (file: File) =>
  file.type === "application/pdf" ? "PDFs can be up to 4 MB." : PICTURE_UNREADABLE;

export function sendSize(width: number, height: number, kind: PictureKind): { width: number; height: number } {
  const { edge, least } = SIZES[kind];
  const scale = Math.min(1, Math.max(edge / Math.max(width, height), least / Math.min(width, height)));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

type Encode = (file: File, quality: number, kind: PictureKind) => Promise<File>;

const encode: Encode = async (file, quality, kind) => {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    Object.assign(canvas, sendSize(bitmap.width, bitmap.height, kind));
    const context = canvas.getContext("2d")!;
    const draw = () => context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const save = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    draw();
    let blob = await save("image/webp");
    // Safari writes no WebP. A JPEG has no see-through parts: they would come out black.
    if (blob?.type !== "image/webp") {
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      draw();
      blob = await save("image/jpeg");
    }
    bitmap.close();
    return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
  } catch {
    // Not a picture this browser reads (a PDF, say): it goes as it is.
    return file;
  }
};

/**
 * The form with its pictures small enough for one save, everything in the order it was. It is
 * the same form when they already are; null when they cannot be. One picture at a time: a phone
 * photo takes about 50 MB of memory while it is open.
 */
export async function fitPhotos(
  form: FormData,
  kind: PictureKind,
  { make = encode, most = SAVE_BYTES, each = FILE_BYTES }: { make?: Encode; most?: number; each?: number } = {},
): Promise<FormData | null> {
  const fits = (values: FormDataEntryValue[]) => {
    const sizes = values.map((v) => (v instanceof File ? v.size : 0));
    return sizes.every((size) => size <= each) && sizes.reduce((sum, size) => sum + size, 0) <= most;
  };
  const entries = [...form.entries()];
  if (fits(entries.map(([, value]) => value))) return form;
  for (const quality of QUALITIES) {
    const fitted = new FormData();
    for (const [name, value] of entries) {
      fitted.append(name, value instanceof File && value.size > 0 ? await make(value, quality, kind) : value);
    }
    if (fits([...fitted.values()])) return fitted;
  }
  return null;
}
