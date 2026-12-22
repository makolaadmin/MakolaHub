"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cx } from "../lib/cx";
import styles from "./Feedback.module.css";

export type Tone = "info" | "good" | "warn" | "bad";

const toneIcon: Record<Tone, ReactNode> = {
  info: <Info />,
  good: <CircleCheck />,
  warn: <TriangleAlert />,
  bad: <CircleAlert />,
};

export interface NoticeProps {
  tone?: Tone;
  title?: ReactNode;
  children: ReactNode;
  /**
   * Announce the notice when it appears (a form result, a failure). Errors use
   * role="alert", the rest role="status". Static notices on page load leave it off.
   */
  live?: boolean;
  className?: string;
}

/** An inline message: the admin flash banner and the POS notice (UI_UX §3.4, §4.4). */
export function Notice({ tone = "info", title, children, live = false, className }: NoticeProps) {
  return (
    <div
      role={live ? (tone === "bad" ? "alert" : "status") : undefined}
      className={cx(styles.notice, styles[tone], className)}
    >
      <span className={styles.icon} aria-hidden="true">
        {toneIcon[tone]}
      </span>
      <div>
        {title ? <p className={styles.noticeTitle}>{title}</p> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}

interface ToastItem {
  id: number;
  message: string;
  tone: "good" | "info";
}

const ToastContext = createContext<((message: string, tone?: "good" | "info") => void) | null>(null);

/**
 * Transient confirmations (the POS flash pill). The live region is always in the
 * page, so screen readers announce each message. The back office uses inline
 * notices instead (UI_UX §4.4: no toasts).
 */
export function ToastProvider({ children, duration = 3500 }: { children: ReactNode; duration?: number }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const show = useCallback(
    (message: string, tone: "good" | "info" = "good") => {
      const id = nextId.current++;
      setItems((current) => [...current.slice(-2), { id, message, tone }]);
      timers.current.set(
        id,
        setTimeout(() => {
          setItems((current) => current.filter((item) => item.id !== id));
          timers.current.delete(id);
        }, duration),
      );
    },
    [duration],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div role="status" aria-live="polite" className={styles.toastRegion}>
        {items.map((item) => (
          <div key={item.id} className={styles.toast}>
            {item.tone === "good" ? <CircleCheck className={styles.toastIcon} aria-hidden="true" /> : null}
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast needs a ToastProvider");
  return show;
}

export interface EmptyStateProps {
  icon: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3 | 4;
}

export function EmptyState({ icon, title, children, action, headingLevel = 3 }: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <Heading className={styles.emptyTitle}>{title}</Heading>
      {children ? <div className={styles.emptyText}>{children}</div> : null}
      {action ? <div className={styles.emptyAction}>{action}</div> : null}
    </div>
  );
}

export interface SpinnerProps {
  /** Announced to screen readers. */
  label?: string;
  size?: number;
}

export function Spinner({ label = "Loading", size = 20 }: SpinnerProps) {
  return (
    <span role="status" className={styles.spinner}>
      <span className={styles.ring} style={{ width: size, height: size }} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
