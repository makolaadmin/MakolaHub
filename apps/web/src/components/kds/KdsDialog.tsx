"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import styles from "./kds.module.css";

/**
 * A dialog over the display (ADR-103): a soft backdrop, Escape or a tap outside to close,
 * and focus back on the button that opened it. History is a card in the middle that rises
 * into place. To make is `side`: like Admin's side panel, a card on the right that slides
 * in under the top bar (so the day tabs stay in reach), with its buttons in a footer.
 * Printing shows only the panel's printable part.
 */
export function KdsDialog({
  title,
  onClose,
  tools,
  side,
  footer,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  /** Buttons beside Close, such as Print. */
  readonly tools?: ReactNode;
  /** On the right, under the top bar, as Admin's side panel. */
  readonly side?: boolean;
  /** Buttons that stay at the foot while the body scrolls. */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}) {
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    card.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  return (
    <div className={styles.dialogLayer} data-side={side || undefined}>
      <div className={styles.scrim} aria-hidden="true" onClick={onClose} />
      <div
        ref={card}
        className={styles.dialog}
        data-side={side || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <header className={styles.dialogHead}>
          <h2 id={id}>{title}</h2>
          <span className={styles.dialogTools}>
            {tools}
            <button type="button" className={styles.iconButton} aria-label="Close" onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </button>
          </span>
        </header>
        <div className={styles.dialogBody}>{children}</div>
        {footer ? <footer className={styles.dialogFoot}>{footer}</footer> : null}
      </div>
    </div>
  );
}
