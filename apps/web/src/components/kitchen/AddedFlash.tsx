"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { Money } from "@makola/ui";
import styles from "./kitchen.module.css";

/** What the card shows: a dish just added, or a short problem message. */
export type Flash =
  | { kind: "added"; name: string; detail?: string; quantity: number; cents: number; imageUrl: string | null }
  | { kind: "problem"; message: string };

type Shown = Flash & { id: number };

const VISIBLE_MS = 3200;

/**
 * One confirmation card at a time (owner request): a new one takes the old
 * one's place, and the old one fades out underneath instead of stacking.
 * The live region stays in the page so screen readers announce each one.
 */
export function useFlash() {
  const [current, setCurrent] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState<Shown | null>(null);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setCurrent((shown) => {
      if (shown) setLeaving(shown);
      return null;
    });
  }, []);

  const flash = useCallback(
    (next: Flash) => {
      if (timer.current) clearTimeout(timer.current);
      setCurrent((shown) => {
        if (shown) setLeaving(shown);
        return { ...next, id: nextId.current++ };
      });
      timer.current = setTimeout(dismiss, VISIBLE_MS);
    },
    [dismiss],
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const region = (
    <div className={styles.flashRegion} role="status" aria-live="polite">
      {leaving ? <FlashCard key={leaving.id} flash={leaving} leaving onGone={() => setLeaving(null)} /> : null}
      {current ? <FlashCard key={current.id} flash={current} onClose={dismiss} /> : null}
    </div>
  );

  return { flash, region };
}

function FlashCard({
  flash,
  leaving = false,
  onClose,
  onGone,
}: {
  flash: Shown;
  leaving?: boolean;
  onClose?: () => void;
  onGone?: () => void;
}) {
  return (
    <div
      className={styles.flash}
      data-leaving={leaving || undefined}
      data-kind={flash.kind}
      aria-hidden={leaving || undefined}
      onAnimationEnd={leaving ? onGone : undefined}
    >
      {flash.kind === "added" ? (
        <>
          <span className={styles.flashThumb} aria-hidden="true">
            {flash.imageUrl ? (
              // Storage images are already sized (900px WebP).
              // eslint-disable-next-line @next/next/no-img-element
              <img src={flash.imageUrl} alt="" width={48} height={48} />
            ) : (
              <CircleCheck />
            )}
          </span>
          <span className={styles.flashText}>
            <span className={styles.flashTitle}>
              <CircleCheck aria-hidden="true" />
              Added to your order
            </span>
            <span className={styles.flashName}>
              {flash.quantity > 1 ? `${flash.quantity} × ` : ""}
              {flash.name}
            </span>
            {flash.detail ? <span className={styles.flashDetail}>{flash.detail}</span> : null}
          </span>
          <span className={styles.flashPrice}>
            <Money cents={flash.cents} />
          </span>
        </>
      ) : (
        <>
          <CircleAlert className={styles.flashAlert} aria-hidden="true" />
          <span className={styles.flashText}>
            <span className={styles.flashName}>{flash.message}</span>
          </span>
        </>
      )}
      {onClose ? (
        <button type="button" className={styles.flashClose} aria-label="Dismiss" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
