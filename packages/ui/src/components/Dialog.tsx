"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { TriangleAlert, X } from "lucide-react";
import { cx } from "../lib/cx";
import { useHoldPageScroll } from "../lib/page-scroll";
import { Button, IconButton } from "./Button";
import styles from "./Dialog.module.css";

export interface DialogProps {
  open: boolean;
  /** Called on Escape, the close button, a backdrop click, or a native close. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Actions, right-aligned: secondary first, primary or danger last. */
  footer?: ReactNode;
  /** `sm` for confirmations (a question and two buttons). */
  size?: "sm" | "md" | "wide";
  /** Element to focus when the dialog opens; defaults to the first focusable one. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Backdrop clicks close the dialog unless false (for example when a form has unsaved input). */
  dismissOnBackdrop?: boolean;
  closeLabel?: string;
  warning?: boolean;
  className?: string;
}

/**
 * A modal dialog on the native <dialog> element with showModal(): the rest of the
 * page is inert, so focus stays inside, and it does not scroll. Escape closes it, and focus returns to the
 * element that opened it (UI_UX §7).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  initialFocus,
  dismissOnBackdrop = true,
  closeLabel = "Close",
  warning = false,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const pressStartedOnBackdrop = useRef(false);
  const closingFromProp = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useHoldPageScroll(open);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      initialFocus?.current?.focus();
    } else if (!open && dialog.open) {
      closingFromProp.current = true;
      dialog.close();
    }
  }, [open, initialFocus]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    function handleCancel(event: Event) {
      // Escape: let the owner decide (its state closes the dialog).
      event.preventDefault();
      onCloseRef.current();
    }
    function handleClose() {
      const target = returnTo.current;
      returnTo.current = null;
      if (target?.isConnected) target.focus();
      // A close the owner asked for is not reported back to it.
      if (!closingFromProp.current) onCloseRef.current();
      closingFromProp.current = false;
    }
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cx(styles.dialog, size === "wide" && styles.wide, size === "sm" && styles.small, className)}
      onPointerDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // The surface fills the dialog box, so only backdrop presses target the dialog itself.
        if (dismissOnBackdrop && pressStartedOnBackdrop.current && event.target === event.currentTarget) onClose();
        pressStartedOnBackdrop.current = false;
      }}
    >
      {open ? (
        <div className={styles.surface}>
          <header className={styles.head}>
            <div className={styles.headText}>
              <h2 id={titleId} className={styles.title}>
                {warning ? <TriangleAlert className={styles.warning} aria-hidden="true" /> : null}
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className={styles.description}>
                  {description}
                </p>
              ) : null}
            </div>
            <IconButton label={closeLabel} icon={<X />} onClick={onClose} />
          </header>
          {children ? <div className={styles.body}>{children}</div> : null}
          {footer ? <footer className={styles.footer}>{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  /** A question: "Clear this order?" (UI_UX §3.4 confirmation pattern). */
  title: ReactNode;
  /** Explains the consequences. */
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for destructive confirmations. */
  tone?: "danger" | "primary";
  pending?: boolean;
  pendingLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A confirmation whose safe action has focus when it opens. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  pending = false,
  pendingLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={body}
      initialFocus={cancelRef}
      warning={tone === "danger"}
      size="sm"
      footer={
        <>
          <Button ref={cancelRef} size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={tone === "danger" ? "danger-solid" : "primary"}
            onClick={onConfirm}
            pending={pending}
            pendingLabel={pendingLabel}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
