"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useHoldPageScroll } from "@makola/ui";
import styles from "./side-panel.module.css";

/**
 * The right-hand panel of Admin pages, as on Kitchen displays (owner request,
 * 2026-12-21): a white card on the right over a dark backdrop, a scrolling body and
 * a footer that stays put. Escape, × or a click on the backdrop closes it; the first
 * field takes focus when it opens, and focus returns to the opener when it closes.
 * The page's content and the sidebar sit under the backdrop while it is open; only
 * the top bar stays light and usable (owner request, 2026-12-22).
 */
export function SidePanel({
  title,
  description,
  footer,
  onClose,
  dismissOnBackdrop = true,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  /** False while a form has unsaved input. */
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const onCloseRef = useRef(onClose);
  useHoldPageScroll(true);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    // The first field of the body, not the close button.
    const body = ref.current?.querySelector<HTMLElement>("[data-panel-body]");
    (
      body?.querySelector<HTMLElement>("input:not([type=hidden], [type=file], [disabled]), select, textarea") ??
      ref.current
    )?.focus();
    // The page's content rests behind the panel (no focus, no clicks, no scrolling);
    // the sidebar sits under the backdrop and the top bar stays usable.
    const main = document.getElementById("main");
    const rest = main && !main.hasAttribute("inert") ? [main] : [];
    for (const el of rest) el.setAttribute("inert", "");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      for (const el of rest) el.removeAttribute("inert");
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={styles.layer}>
      <div
        className={styles.scrim}
        aria-hidden="true"
        onClick={() => {
          if (dismissOnBackdrop) onClose();
        }}
      />
      <aside
        ref={ref}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        <header className={styles.head}>
          <div>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className={styles.description}>
                {description}
              </p>
            ) : null}
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
            <X aria-hidden="true" />
          </button>
        </header>
        <div className={styles.body} data-panel-body="">
          {children}
        </div>
        {footer ? <footer className={styles.foot}>{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}

/**
 * A section of a side panel: a small uppercase name (with an optional control beside it),
 * then its fields. `quiet` keeps the name for screen readers only, for a first section
 * that the panel's own title already names.
 */
export function PanelSection({
  title,
  aside,
  quiet = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  quiet?: boolean;
  children: ReactNode;
}) {
  const heading = <h3 className={quiet ? "sr-only" : styles.sectionHead}>{title}</h3>;
  return (
    <section className={styles.section} aria-label={title}>
      {aside ? (
        <div className={styles.sectionRow}>
          {heading}
          {aside}
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}
