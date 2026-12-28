"use client";

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { Trash2, Upload } from "lucide-react";
import { Button } from "@makola/ui";
import styles from "./image-field.module.css";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * One picture in a side panel (ADR-154): a tile with the picture, or what stands in for it, and
 * its buttons beside it. A file can also be dropped on the row.
 */
export function ImageField({
  label,
  name,
  url,
  fallback,
  whole = false,
  disabled = false,
  onPick,
  onRemove,
  onError,
}: {
  /** Over the field: "Photo", "Logo". */
  label: string;
  /** What the file box is called: "Category photo". */
  name: string;
  url: string | null;
  /** Shown in the tile until there is a picture. */
  fallback: ReactNode;
  /** The whole picture with room around it, as a logo needs; otherwise it fills the tile. */
  whole?: boolean;
  disabled?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (file: File | undefined) => {
    if (!file) return;
    if (TYPES.includes(file.type)) onPick(file);
    else onError("Choose a JPG, PNG or WebP picture.");
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) take(e.dataTransfer.files[0]);
  };

  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div
        className={styles.row}
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={drop}
      >
        <label className={styles.tile} data-has-image={url ? "" : undefined} data-whole={whole || undefined}>
          {/* A local preview (blob URL) or the stored picture. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url ? <img src={url} alt="" /> : <span aria-hidden="true">{fallback}</span>}
          {/* The button beside it is the one the keyboard reaches. */}
          <input
            ref={input}
            type="file"
            accept={TYPES.join(",")}
            aria-label={name}
            tabIndex={-1}
            disabled={disabled}
            onChange={(e) => {
              take(e.target.files?.[0]);
              // The same file can be chosen again after Remove.
              e.target.value = "";
            }}
          />
        </label>
        {disabled ? null : (
          <div className={styles.side}>
            <div className={styles.buttons}>
              <Button size="sm" icon={<Upload aria-hidden="true" />} onClick={() => input.current?.click()}>
                {url ? "Replace" : "Upload"}
              </Button>
              {url ? (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 aria-hidden="true" />}
                  aria-label={`Remove ${label.toLowerCase()}`}
                  onClick={onRemove}
                >
                  Remove
                </Button>
              ) : null}
            </div>
            <span className={styles.hint}>{over ? "Drop it here" : "JPG, PNG or WebP"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
