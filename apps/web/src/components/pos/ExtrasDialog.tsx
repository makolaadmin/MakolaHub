"use client";

import { Check, Mail, TicketPercent, X } from "lucide-react";
import { Dialog, Money, Switch } from "@makola/ui";
import { formatCents } from "@/lib/catalogue/paths";
import type { PosPoints } from "@/lib/pos/actions";
import { DialogLine } from "./DialogLine";
import styles from "./small-dialog.module.css";

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  /** The code on the order, and what it takes off once the server has accepted it. */
  readonly code: string | null;
  readonly codeCents: number | null;
  readonly input: string;
  readonly onInput: (value: string) => void;
  readonly onApply: () => void;
  readonly onRemove: () => void;
  readonly note: { tone: "info" | "bad"; text: string } | null;
  /** The found customer's points; null without a customer or a programme. */
  readonly program: PosPoints | null;
  readonly pointsOn: boolean;
  readonly onPoints: (on: boolean) => void;
  /** A new customer's email, kept with their record; null when there is none to keep. */
  readonly email: string | null;
  readonly onEmail: (value: string) => void;
}

const count = (points: number) => points.toLocaleString("en-US");

/** A promo code or a customer's points (one per order, ADR-079), on both sides of the till. */
export function ExtrasDialog({
  open,
  onClose,
  code,
  codeCents,
  input,
  onInput,
  onApply,
  onRemove,
  note,
  program,
  pointsOn,
  onPoints,
  email,
  onEmail,
}: Props) {
  const enough = program !== null && program.balance >= program.reward_points;
  return (
    <Dialog open={open} onClose={onClose} title="Extras" size="sm" className={`${styles.dialog} ${styles.extras}`}>
      <div className={styles.form}>
        {code && codeCents !== null ? (
          <div className={styles.saved} role="group" aria-label="Promo code">
            <span className={styles.tick} aria-hidden="true">
              <Check />
            </span>
            <span className={styles.person}>
              <strong>{code}</strong>
              <span>
                −<Money cents={codeCents} />
              </span>
            </span>
            <button type="button" aria-label="Remove the code" onClick={onRemove}>
              <X aria-hidden="true" />
            </button>
          </div>
        ) : (
          <form
            className={styles.code}
            onSubmit={(event) => {
              event.preventDefault();
              onApply();
            }}
          >
            <DialogLine
              icon={<TicketPercent />}
              label="Promo code"
              maxLength={20}
              value={input}
              onChange={(event) => onInput(event.target.value.toUpperCase())}
            />
            <button type="submit" disabled={!input.trim() || code !== null}>
              Apply
            </button>
          </form>
        )}
        <p className={styles.codeNote} data-tone={note?.tone} role="status">
          {note?.text}
        </p>
        {program ? (
          <Switch
            className={styles.points}
            label={`Use ${count(program.reward_points)} points for ${formatCents(program.reward_value_cents)} off`}
            hint={
              enough
                ? `${count(program.balance)} points.${code ? " Remove the code to use them." : ""}`
                : `${count(program.balance)} of ${count(program.reward_points)} points.`
            }
            checked={pointsOn}
            disabled={!enough || code !== null}
            onChange={(event) => onPoints(event.target.checked)}
          />
        ) : null}
        {email !== null ? (
          <DialogLine
            icon={<Mail />}
            label="Customer email"
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
          />
        ) : null}
        <button type="button" className={styles.done} onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
