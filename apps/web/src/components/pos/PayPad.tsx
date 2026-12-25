"use client";

import { useState } from "react";
import { Delete } from "lucide-react";
import { Money } from "@makola/ui";
import { pressKey, type KeypadKey, type KeypadKind } from "@/lib/pos/checkout";
import styles from "./checkout.module.css";

/** A line's quantity or weight, typed on the keypad. */
export interface KeypadEntry {
  /** Another one starts the display afresh. */
  readonly id: string;
  readonly label: string;
  readonly kind: Exclude<KeypadKind, "cash">;
  /** What it is now, shown until a key is pressed. */
  readonly current: string;
  readonly unit: string | null;
  /** What one costs, so its price shows while it is typed. */
  readonly unitCents: number;
  /** Why the number cannot be used, or null. */
  readonly check: (text: string) => string | null;
  readonly onDone: (text: string) => void;
  readonly onCancel: () => void;
}

export interface PadMessage {
  readonly tone: "bad" | "warn" | "info";
  readonly text: string;
}

export interface PadRow {
  readonly label: string;
  /** Null while the server works it out. */
  readonly cents: number | null;
  readonly kind?: string;
}

interface Props {
  /** Subtotal, savings, tax and fees. */
  readonly rows: readonly PadRow[];
  /** What to pay; null while the server works it out. */
  readonly totalCents: number | null;
  readonly message: PadMessage | null;
  readonly entry?: KeypadEntry | null;
  readonly disabled: boolean;
  readonly pending: boolean;
  /** The total is the one before the last change: it is dimmed until it is right. */
  readonly settling?: boolean;
  /** Set when a manager must approve first: one button in place of Tender. */
  readonly onApproval?: (() => void) | null;
  readonly onTender: () => void;
}

const KEYS: readonly KeypadKey[] = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "back"];

/**
 * The right side of Checkout (ADR-096, ADR-109): the total, and Tender, which opens the window that
 * takes the money. The keypad is there only while a quantity or a weight is typed; the total and
 * the button keep their places.
 */
export function PayPad({
  rows,
  totalCents,
  message,
  entry = null,
  disabled,
  pending,
  settling = false,
  onApproval = null,
  onTender,
}: Props) {
  return (
    <section
      className={styles.pay}
      aria-label="Payment"
      data-settling={settling && totalCents !== null && !disabled && !entry ? "" : undefined}
    >
      <dl className={styles.sums}>
        {rows.map((row) => (
          <div key={row.label} data-kind={row.kind}>
            <dt>{row.label}</dt>
            <dd>
              {row.kind === "savings" ? "−" : null}
              {row.cents === null ? "…" : <Money cents={row.cents} />}
            </dd>
          </div>
        ))}
        <div className={styles.total}>
          <dt>Total</dt>
          <dd data-wait={totalCents === null || settling ? "" : undefined}>
            {totalCents === null ? "…" : <Money cents={totalCents} />}
          </dd>
        </div>
      </dl>

      <div className={styles.room}>{entry ? <LineKeypad key={entry.id} entry={entry} message={message} /> : null}</div>

      {/* Its line is always there, so a message moves nothing. */}
      {entry ? null : (
        <p className={styles.message} data-tone={message?.tone} role="status">
          {message?.text}
        </p>
      )}

      {onApproval ? (
        <button type="button" className={styles.approve} disabled={pending} onClick={onApproval}>
          Manager approval
        </button>
      ) : (
        <button
          type="button"
          className={styles.cash}
          disabled={disabled || pending || settling || totalCents === null || entry !== null}
          onClick={onTender}
        >
          Tender
          {totalCents ? <Money cents={totalCents} /> : null}
        </button>
      )}
    </section>
  );
}

function LineKeypad({ entry, message }: { entry: KeypadEntry; message: PadMessage | null }) {
  const [text, setText] = useState("");
  const wrong = text ? entry.check(text) : null;
  return (
    <>
      {/* The number being typed, and under it what it comes to, or what is wrong. Always two rows. */}
      <div className={styles.display} data-entry="">
        <div>
          <span>{entry.label}</span>
          <strong data-empty={text ? undefined : ""}>
            {text || entry.current}
            {entry.unit ? ` ${entry.unit}` : ""}
          </strong>
        </div>
        {message || wrong ? (
          <p data-tone={message?.tone ?? "bad"} role="status">
            {message?.text ?? wrong}
          </p>
        ) : (
          <p role="status">
            Price <Money cents={Math.round(entry.unitCents * Number(text || entry.current))} />
          </p>
        )}
      </div>
      <div className={styles.keys} role="group" aria-label={entry.label}>
        <div className={styles.amounts}>
          <button type="button" className={styles.amount} onClick={entry.onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.amount}
            data-main=""
            disabled={!text || wrong !== null}
            onClick={() => entry.onDone(text)}
          >
            Done
          </button>
        </div>
        <div className={styles.pad}>
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={styles.key}
              aria-label={key === "back" ? "Delete the last digit" : key === "." ? "Point" : undefined}
              disabled={key === "." && entry.kind === "count"}
              onClick={() => setText(pressKey(text, key, entry.kind))}
            >
              {key === "back" ? <Delete aria-hidden="true" /> : key}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
