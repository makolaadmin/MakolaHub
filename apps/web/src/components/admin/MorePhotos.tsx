"use client";

import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./admin.module.css";

/** The server's own limit (private.gallery_limit, 0091). */
const MOST = 8;
/** The longest edge the server stores (lib/admin/image MAX_EDGE): a bigger file is only a slower upload. */
const EDGE = 1200;

/**
 * A photo made smaller in the browser before it is sent, so several fit in one save
 * (Server Actions take 4.5 MB). The server decodes, checks and converts it again.
 * A file the browser cannot read (HEIC on some computers) is sent as it is.
 */
async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

interface NewPhoto {
  key: number;
  file: File;
  url: string;
}

/**
 * A Store product's extra photos (ADR-101): they show on its page after the main
 * photo. Removing and adding take effect on Save, with the rest of the form: the
 * removed ones go as `removePhoto`, the new files as `morePhoto`.
 */
export function MorePhotos({
  photos,
  onProblem,
}: {
  photos: readonly { id: string; url: string }[];
  onProblem: (message: string | null) => void;
}) {
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<NewPhoto[]>([]);
  const files = useRef<HTMLInputElement>(null);
  const next = useRef(0);

  // The form sends what this input holds.
  useEffect(() => {
    if (!files.current) return;
    const list = new DataTransfer();
    for (const photo of added) list.items.add(photo.file);
    files.current.files = list.files;
  }, [added]);

  // Previews are let go when one is taken out, and the rest when the page closes.
  const shown = useRef(added);
  useEffect(() => {
    shown.current = added;
  }, [added]);
  useEffect(() => () => shown.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const kept = photos.filter((p) => !removed.includes(p.id));
  const room = MOST - kept.length - added.length;

  return (
    <div className={styles.morePhotos}>
      <ul className={styles.morePhotoList} aria-label="More photos">
        {kept.map((photo, i) => (
          <li key={photo.id} className={styles.morePhoto}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="" />
            <button
              type="button"
              className={styles.morePhotoRemove}
              aria-label={`Remove photo ${i + 1}`}
              onClick={() => setRemoved((ids) => [...ids, photo.id])}
            >
              <X aria-hidden="true" />
            </button>
          </li>
        ))}
        {added.map((photo, i) => (
          <li key={photo.key} className={styles.morePhoto} data-new="">
            {/* A local preview (blob URL). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="" />
            <button
              type="button"
              className={styles.morePhotoRemove}
              aria-label={`Remove new photo ${i + 1}`}
              onClick={() => {
                URL.revokeObjectURL(photo.url);
                setAdded((list) => list.filter((p) => p.key !== photo.key));
              }}
            >
              <X aria-hidden="true" />
            </button>
          </li>
        ))}
        {room > 0 ? (
          <li>
            <label className={styles.morePhotoAdd}>
              <ImagePlus aria-hidden="true" />
              <span className="sr-only">Add more photos</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={async (event) => {
                  const picked = [...(event.target.files ?? [])];
                  event.target.value = "";
                  if (picked.length === 0) return;
                  const shrunk = await Promise.all(picked.slice(0, room).map(shrink));
                  const big = shrunk.some((f) => f.size > 4 * 1024 * 1024);
                  onProblem(
                    big ? "Photos can be up to 4 MB." : picked.length > room ? `Up to ${MOST} more photos.` : null,
                  );
                  const fit = shrunk.filter((f) => f.size <= 4 * 1024 * 1024);
                  setAdded((list) => [
                    ...list,
                    ...fit.map((file) => ({ key: next.current++, file, url: URL.createObjectURL(file) })),
                  ]);
                }}
              />
            </label>
          </li>
        ) : null}
      </ul>
      {removed.map((id) => (
        <input key={id} type="hidden" name="removePhoto" value={id} />
      ))}
      <input ref={files} type="file" name="morePhoto" multiple hidden tabIndex={-1} aria-hidden="true" />
    </div>
  );
}
