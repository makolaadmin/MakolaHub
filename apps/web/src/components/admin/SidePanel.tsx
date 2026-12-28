"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useHoldPageScroll } from "@makola/ui";
import styles from "./side-panel.module.css";

/**
 * The right-hand panel of Admin pages, as on Kitchen displays (owner request,
 * 2026-12-21): a white card on the right over a dark backdrop, a scrolling body and
 * a footer that stays put. Escape, × or a click outside closes it; with something entered and
 * not saved, the first click outside only says so (owner request, 2026-12-27). The first
 * field takes focus when it opens, and focus returns to the opener when it closes.
 * The page's content and the sidebar sit under the backdrop while it is open; only
 * the top bar stays light and usable (owner request, 2026-12-22).
 */
export function SidePanel({
  title,
  description,
  footer,
  error,
  onClose,
  unsaved = false,
  busy = false,
  wide = false,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  /** Why the last save was refused: beside the buttons, so it is in view however far the body is scrolled. */
  error?: string | null;
  onClose: () => void;
  /** Something is entered and not saved. "typed": the panel sees it for itself, from its fields and buttons. */
  unsaved?: boolean | "typed";
  /** A save is under way: a click outside waits for it. */
  busy?: boolean;
  /** Room for a list with columns: the stock history, a delivery (ADR-112). */
  wide?: boolean;
  /** A page's own class on the panel, for type it scopes (the asset pages, ADR-108). */
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const onCloseRef = useRef(onClose);
  const touched = useRef(false);
  /** A click outside was answered with "Not saved"; the next one closes. */
  const [warned, setWarned] = useState(false);
  const edit = () => {
    touched.current = true;
    setWarned(false);
  };
  const clickOutside = () => {
    if (busy) return;
    if (!warned && (unsaved === "typed" ? touched.current : unsaved)) return setWarned(true);
    onClose();
  };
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
      <div className={styles.scrim} aria-hidden="true" onClick={clickOutside} />
      <aside
        ref={ref}
        className={[styles.panel, wide && styles.widePanel, className].filter(Boolean).join(" ")}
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
        <div
          className={styles.body}
          data-panel-body=""
          onChangeCapture={edit}
          onDropCapture={edit}
          onClickCapture={(e) => {
            // Add, Remove and the like change the form too; what only opens a list does not.
            const button = (e.target as Element).closest("button");
            if (button && !button.hasAttribute("aria-expanded") && !button.hasAttribute("aria-haspopup")) edit();
          }}
        >
          {children}
        </div>
        {footer || error || warned ? (
          <footer className={styles.foot}>
            {warned ? (
              <p className={styles.warning} role="status">
                Not saved. Click again to close.
              </p>
            ) : error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            {footer}
          </footer>
        ) : null}
      </aside>
    </div>,
    // Inside the frame, which carries the color the admin chose (ADR-118).
    document.querySelector("[data-admin-color]") ?? document.body,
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
