"use client";

import { useState } from "react";
import { Banknote, CreditCard, Delete } from "lucide-react";
import { ConfirmDialog, Money } from "@makola/ui";
import { formatCents } from "@/lib/catalogue/paths";
import { cashAmounts, pressKey, toCents, type KeypadKey, type KeypadKind } from "@/lib/pos/checkout";
import type { Payment } from "./useOrder";
import styles from "./checkout.module.css";

/** A line's quantity or weight, typed on the same keypad instead of the cash. */
export interface KeypadEntry {
  /** Another one starts the display afresh. */
  readonly id: string;
  readonly label: string;
  readonly kind: Exclude<KeypadKind, "cash">;
  /** What it is now, shown until a key is pressed. */
  readonly current: string;
  readonly unit: string | null;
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
  /** The total is the one before the last change: it is dimmed, and nothing is paid until it is right. */
  readonly settling?: boolean;
  /** Set when a manager must approve first: one button in place of Card and Cash. */
  readonly onApproval?: (() => void) | null;
  readonly onPay: (payment: Payment) => void;
  /** Any key, so an old message can go. */
  readonly onTouch?: () => void;
}

const KEYS: readonly KeypadKey[] = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "back"];
const dollars = (cents: number) => (cents / 100).toFixed(2);
/** "$70", or "$70.50" */
const note = (cents: number) => (cents % 100 ? formatCents(cents) : `$${(cents / 100).toLocaleString("en-US")}`);

/**
 * The right side of Checkout (ADR-096): the total, the cash received, the keypad and the two ways
 * to pay. There is no payment step: the change shows while the cash is typed, and Cash records it.
 * Cash with nothing typed is the exact amount. Every part keeps its place and size, whatever it says.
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
  onPay,
  onTouch,
}: Props) {
  const [cash, setCash] = useState("");
  // An amount from a button is whole: the next digit starts a new one.
  const [preset, setPreset] = useState(false);
  const [typed, setTyped] = useState<{ id: string; text: string }>({ id: "", text: "" });
  const [card, setCard] = useState(false);

  const entryText = entry && typed.id === entry.id ? typed.text : "";
  const press = (key: KeypadKey) => {
    onTouch?.();
    if (entry) {
      setTyped({ id: entry.id, text: pressKey(entryText, key, entry.kind) });
      return;
    }
    setCash(pressKey(preset ? "" : cash, key, "cash"));
    setPreset(false);
  };
  const give = (cents: number) => {
    onTouch?.();
    setCash(dollars(cents));
    setPreset(true);
  };

  const total = totalCents ?? 0;
  const received = cash ? toCents(cash) : null;
  const short = received !== null && totalCents !== null && received < total;
  const change = received !== null && totalCents !== null && !short ? received - total : null;
  const entryError = entry && entryText ? entry.check(entryText) : null;
  const blocked = disabled || pending || settling || totalCents === null || entry !== null;
  const amounts = cashAmounts(total);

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

      <div className={styles.display} data-entry={entry ? "" : undefined}>
        <span>{entry ? entry.label : "Cash received"}</span>
        <strong data-empty={(entry ? entryText : cash) ? undefined : ""}>
          {entry ? `${entryText || entry.current}${entry.unit ? ` ${entry.unit}` : ""}` : `$${cash || "0.00"}`}
        </strong>
      </div>

      <div className={styles.pad} role="group" aria-label={entry ? entry.label : "Cash received"}>
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={styles.key}
            aria-label={key === "back" ? "Delete the last digit" : key === "." ? "Point" : undefined}
            disabled={pending || (key === "." && entry?.kind === "count")}
            onClick={() => press(key)}
          >
            {key === "back" ? <Delete aria-hidden="true" /> : key}
          </button>
        ))}
        {entry ? (
          <div className={styles.side} data-entry="">
            <button type="button" className={styles.amount} onClick={entry.onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.amount}
              data-main=""
              disabled={!entryText || entry.check(entryText) !== null}
              onClick={() => entry.onDone(entryText)}
            >
              Done
            </button>
          </div>
        ) : (
          <div className={styles.side}>
            {[total, ...amounts].map((cents, index) => (
              <button
                key={index}
                type="button"
                className={styles.amount}
                aria-pressed={preset && received === cents}
                disabled={pending || settling || !totalCents}
                onClick={() => give(cents)}
              >
                {index === 0 ? "Exact" : note(cents)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* One line that is always there: what is wrong, or else the change. */}
      {message || entryError ? (
        <p className={styles.line} data-tone={message?.tone ?? "bad"} role="status">
          {message?.text ?? entryError}
        </p>
      ) : settling ? (
        <p className={styles.line} role="status" />
      ) : short ? (
        <p className={styles.line} data-tone="warn" data-sum="" role="status">
          Still to pay <Money cents={total - received} />
        </p>
      ) : change !== null && !entry ? (
        <p className={styles.line} data-tone="good" data-sum="" role="status">
          Change <Money cents={change} />
        </p>
      ) : (
        <p className={styles.line} role="status" />
      )}

      {onApproval ? (
        <button type="button" className={styles.approve} disabled={pending} onClick={onApproval}>
          Manager approval
        </button>
      ) : (
        <div className={styles.payRow}>
          <button type="button" className={styles.card} disabled={blocked} onClick={() => setCard(true)}>
            <CreditCard aria-hidden="true" />
            Card
          </button>
          <button
            type="button"
            className={styles.cash}
            disabled={blocked || short}
            onClick={() => onPay({ method: "cash", receivedCents: received })}
          >
            <Banknote aria-hidden="true" />
            {pending ? "Saving…" : "Cash"}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={card}
        title={`Charge ${formatCents(total)} on the card machine`}
        body="Continue when the machine says it is approved."
        confirmLabel="Card approved"
        cancelLabel="Go back"
        tone="primary"
        onCancel={() => setCard(false)}
        onConfirm={() => {
          setCard(false);
          onPay({ method: "card_present", receivedCents: null });
        }}
      />
    </section>
  );
}
