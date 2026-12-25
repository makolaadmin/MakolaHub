"use client";

import { useRef, useState } from "react";
import { CART_MAX_QUANTITY } from "@/lib/cart/codec";
import styles from "./quantity-input.module.css";

/** Why a typed number was lowered in the cart: what is left, or the cart's limit. */
export function cappedMessage(left: number | null): string {
  return left !== null && left < CART_MAX_QUANTITY
    ? `Only ${left} left.`
    : `You can have up to ${CART_MAX_QUANTITY} of one item.`;
}

/**
 * The number between − and + that can be typed in (UI_UX §3.6, owner request 2026-12-24).
 * A tap selects it (a number keypad on phones); Enter or leaving it keeps the number, Escape puts
 * the old one back, and an empty box keeps the old one. The number is kept between `min` and
 * `max`: `capped` says it was more than `max`, so the caller can say why. Nothing is sent while
 * typing: `onCommit` runs once, and only for a new number.
 */
export function QuantityInput({
  value,
  min,
  max,
  label,
  disabled = false,
  onCommit,
  className,
  announce,
}: {
  value: number;
  min: number;
  max: number;
  /** The box's name for screen readers, such as "Quantity of Peace Chin Chin". */
  label: string;
  disabled?: boolean;
  onCommit: (quantity: number, capped: boolean) => void;
  className?: string;
  /** Read out when the number changes (− and +), such as "2 in cart"; kept out of sight. */
  announce?: string;
}) {
  /** What is typed, while typing; null shows the value. */
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  const commit = () => {
    const typed = draft;
    setDraft(null);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (typed === null || typed === "") return;
    const wanted = Number.parseInt(typed, 10);
    if (!Number.isFinite(wanted)) return;
    const next = Math.max(min, Math.min(max, wanted));
    if (next !== value) onCommit(next, wanted > max);
    else if (wanted > max) onCommit(next, true);
  };

  return (
    <>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={3}
        aria-label={label}
        className={`${styles.input} ${className ?? ""}`}
        disabled={disabled}
        value={draft ?? String(value)}
        onFocus={(event) => {
          setDraft(String(value));
          event.currentTarget.select();
        }}
        onChange={(event) => setDraft(event.currentTarget.value.replace(/\D/g, "").slice(0, 3))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            // The old number comes back; inside a dialog, Escape does not also close it.
            event.preventDefault();
            event.stopPropagation();
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
        onBlur={commit}
      />
      {announce ? (
        <span className={styles.live} aria-live="polite">
          {announce}
        </span>
      ) : null}
    </>
  );
}
