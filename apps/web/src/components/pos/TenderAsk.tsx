"use client";

import { useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from "react";
import { Dialog } from "@makola/ui";
import { readablePhone, toE164 } from "@/lib/pos/cart";
import type { TenderDetails } from "@/lib/pos/tender";
import styles from "./tender-ask.module.css";

/** What a payment may ask before the amount, in one small window. */
export type Question = "check" | "direct_pay" | "split";

const TITLE: Record<Question, string> = { check: "Check", direct_pay: "Direct pay", split: "Split between" };
const APPS = ["Zelle", "Cash App", "Venmo", "Other"] as const;
const WAYS = [2, 3, 4, 5, 6] as const;

interface Props {
  readonly question: Question | null;
  /** What was written down before, to correct. */
  readonly details: TenderDetails;
  /** The customer's phone number, when the sale or the order has one. */
  readonly phone: string;
  readonly ways: number;
  readonly onDetails: (details: TenderDetails) => void;
  /** The app, as soon as it is chosen: the customer's screen shows its code (ADR-111). */
  readonly onApp: (app: string) => void;
  readonly onWays: (ways: number) => void;
  /** Left without an answer: a payment may go without its details. */
  readonly onClose: () => void;
}

/** Pops up when a payment type is chosen (ADR-109): what the cashier writes down about it. */
export function TenderAsk({ question, details, phone, ways, onDetails, onApp, onWays, onClose }: Props) {
  /** The first field; for choices the group as a whole, so none looks chosen already. */
  const first = useRef<HTMLInputElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      open={question !== null}
      onClose={onClose}
      title={question ? TITLE[question] : ""}
      size="sm"
      className={styles.dialog}
      initialFocus={question === "check" ? first : choices}
    >
      {question === "check" ? (
        <Check first={first} details={details} phone={phone} onDone={onDetails} onSkip={onClose} />
      ) : question === "direct_pay" ? (
        <DirectPay choices={choices} details={details} onApp={onApp} onDone={onDetails} onSkip={onClose} />
      ) : question === "split" ? (
        <div ref={choices} className={styles.ways} tabIndex={-1}>
          {WAYS.map((n) => (
            <button key={n} type="button" aria-pressed={ways === n} onClick={() => onWays(n)}>
              {n}
            </button>
          ))}
        </div>
      ) : null}
    </Dialog>
  );
}

interface FormProps {
  readonly details: TenderDetails;
  readonly onDone: (details: TenderDetails) => void;
  readonly onSkip: () => void;
}

function Check({
  first,
  details,
  phone: customers,
  onDone,
  onSkip,
}: FormProps & { first: Ref<HTMLInputElement>; phone: string }) {
  const [number, setNumber] = useState(details.reference ?? "");
  const [phone, setPhone] = useState(() => readablePhone(details.payer_phone ?? customers));
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const payer = toE164(phone);
        if (phone.trim() && !payer) setWrong(true);
        else onDone(kept({ reference: number, payer_phone: payer ?? "" }));
      }}
    >
      <Line
        ref={first}
        label="Check number"
        inputMode="numeric"
        maxLength={20}
        value={number}
        onChange={(event) => setNumber(event.target.value)}
      />
      <Line
        label="Phone number"
        type="tel"
        inputMode="tel"
        maxLength={20}
        value={phone}
        error={wrong ? "Enter the number with its area code." : null}
        onChange={(event) => {
          setWrong(false);
          setPhone(event.target.value);
        }}
        onBlur={() => setPhone(readablePhone(phone))}
      />
      <Buttons onSkip={onSkip} ready={Boolean(number.trim() || phone.trim())} />
    </form>
  );
}

function DirectPay({
  choices,
  details,
  onApp,
  onDone,
  onSkip,
}: FormProps & { choices: Ref<HTMLDivElement>; onApp: (app: string) => void }) {
  const [app, setApp] = useState(details.sent_with ?? "");
  const [reference, setReference] = useState(details.reference ?? "");
  const [receipt, setReceipt] = useState(details.receipt_number ?? "");
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (app) onDone(kept({ sent_with: app, reference, receipt_number: receipt }));
      }}
    >
      <div ref={choices} className={styles.apps} role="group" aria-label="Sent with" tabIndex={-1}>
        {APPS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={app === name}
            onClick={() => {
              setApp(name);
              onApp(name);
              field.current?.focus();
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <Line
        ref={field}
        label="Reference number"
        maxLength={40}
        value={reference}
        onChange={(event) => setReference(event.target.value)}
      />
      <Line
        label="Receipt number"
        maxLength={40}
        value={receipt}
        onChange={(event) => setReceipt(event.target.value)}
      />
      <Buttons onSkip={onSkip} ready={app !== ""} />
    </form>
  );
}

/** Only what was filled in. */
const kept = (details: TenderDetails): TenderDetails =>
  Object.fromEntries(
    Object.entries(details)
      .map(([name, value]) => [name, value?.trim()])
      .filter(([, value]) => value),
  );

/** Enter goes on to the next field while that one is empty; from the last it is Done. */
function onEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  const fields = [...(event.currentTarget.form?.querySelectorAll("input") ?? [])];
  const next = fields[fields.indexOf(event.currentTarget) + 1];
  if (!next || next.value) return;
  event.preventDefault();
  next.focus();
}

function Line({
  ref,
  label,
  error = null,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; label: string; error?: string | null }) {
  const field = useId();
  return (
    <div className={styles.line}>
      <label htmlFor={field}>{label}</label>
      <input
        {...input}
        ref={ref}
        id={field}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${field}-error` : undefined}
        onKeyDown={onEnter}
      />
      {error ? (
        <small id={`${field}-error`} role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}

function Buttons({ onSkip, ready }: { onSkip: () => void; ready: boolean }) {
  return (
    <div className={styles.buttons}>
      <button type="button" onClick={onSkip}>
        Skip
      </button>
      <button type="submit" data-main="" disabled={!ready}>
        Done
      </button>
    </div>
  );
}
