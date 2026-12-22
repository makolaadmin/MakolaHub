"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import styles from "./admin.module.css";

/**
 * Admin confirmations as the Kitchen's pop-up card (owner request, 2026-12-21): one
 * small card at the bottom of the page that rises in, stays about three seconds and
 * fades out; a new one takes the old one's place. Problems use the same card with a
 * red icon. The live region stays in the page so screen readers announce each one.
 */
export type AdminFlashTone = "good" | "bad";

type Shown = { id: number; message: string; tone: AdminFlashTone };

const VISIBLE_MS = 3200;

export function useAdminFlash() {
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
    (message: string, tone: AdminFlashTone = "good") => {
      if (timer.current) clearTimeout(timer.current);
      setCurrent((shown) => {
        if (shown) setLeaving(shown);
        return { id: nextId.current++, message, tone };
      });
      timer.current = setTimeout(dismiss, VISIBLE_MS);
    },
    [dismiss],
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const region = (
    <div className={styles.flashRegion} role="status" aria-live="polite">
      {leaving ? <FlashCard key={leaving.id} shown={leaving} leaving onGone={() => setLeaving(null)} /> : null}
      {current ? <FlashCard key={current.id} shown={current} onClose={dismiss} /> : null}
    </div>
  );

  return { flash, region };
}

/** Shows one message once, when the page opens (a save that redirected here). */
export function FlashOnce({ message, tone = "good" }: { message: string; tone?: AdminFlashTone }) {
  const { flash, region } = useAdminFlash();
  useEffect(() => flash(message, tone), [flash, message, tone]);
  return region;
}

function FlashCard({
  shown,
  leaving = false,
  onClose,
  onGone,
}: {
  shown: Shown;
  leaving?: boolean;
  onClose?: () => void;
  onGone?: () => void;
}) {
  return (
    <div
      className={styles.flashCard}
      data-leaving={leaving || undefined}
      data-tone={shown.tone}
      aria-hidden={leaving || undefined}
      onAnimationEnd={leaving ? onGone : undefined}
    >
      {shown.tone === "good" ? (
        <CircleCheck className={styles.flashIcon} aria-hidden="true" />
      ) : (
        <CircleAlert className={styles.flashIcon} aria-hidden="true" />
      )}
      <span className={styles.flashMessage}>{shown.message}</span>
      {onClose ? (
        <button type="button" className={styles.flashClose} aria-label="Dismiss" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
