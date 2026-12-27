"use client";

import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./admin.module.css";

/** The server's own limit (private.gallery_limit, 0091). */
const MOST = 8;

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
                onChange={(event) => {
                  const picked = [...(event.target.files ?? [])];
                  event.target.value = "";
                  if (picked.length === 0) return;
                  onProblem(picked.length > room ? `Up to ${MOST} more photos.` : null);
                  setAdded((list) => [
                    ...list,
                    ...picked
                      .slice(0, room)
                      .map((file) => ({ key: next.current++, file, url: URL.createObjectURL(file) })),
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
