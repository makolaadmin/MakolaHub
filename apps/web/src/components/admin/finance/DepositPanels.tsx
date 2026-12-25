"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea } from "@makola/ui";
import { formatCents, formatDay, parseDollars } from "@/lib/admin/assets";
import {
  coverWords,
  DEPOSIT_LABEL,
  DEPOSIT_METHODS,
  difference,
  signedCents,
  type Deposit,
  type DepositMethod,
  type Payouts,
} from "@/lib/admin/finance";
import { previewDeposit, recordDeposit, voidDeposit, type DepositPreview } from "@/lib/admin/finance-actions";
import { DateField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./finance.module.css";

type Problems = Partial<Record<string, string>>;

/**
 * Record a deposit (ADR-113): the way of paying, the days it holds (suggested: from the first
 * day not deposited to yesterday), what the till took on them, and the amount, so a short
 * deposit shows before it is saved.
 */
export function RecordDepositPanel({
  payouts,
  method: chosen,
  onClose,
  onDone,
}: {
  payouts: Payouts;
  method: DepositMethod | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  // The ways the till took money, else the usual ones; EBT only once it has been taken.
  const offered: readonly DepositMethod[] = payouts.methods.length
    ? payouts.methods.map((m) => m.method)
    : DEPOSIT_METHODS.filter((m) => m !== "ebt_snap");
  const first = payouts.methods.find((m) => m.waitingCents !== 0)?.method;
  const [method, setMethod] = useState<DepositMethod>(chosen ?? first ?? offered[0] ?? "cash");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [on, setOn] = useState(payouts.location.today);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<DepositPreview | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(0);
  const today = payouts.location.today;

  // What the till took on the days; a new way of paying suggests its own days.
  const ask = (next: { method: DepositMethod; from?: string; to?: string }) => {
    const id = ++asked.current;
    void previewDeposit({
      locationId: payouts.location.id,
      method: next.method,
      coversFrom: next.from,
      coversTo: next.to,
    }).then((result) => {
      if (id !== asked.current) return;
      setPreview(result);
      if (result.ok && next.from === undefined) {
        setFrom(result.coversFrom ?? "");
        setTo(result.coversTo ?? "");
      }
    });
  };
  useEffect(() => {
    ask({ method });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cents = parseDollars(amount);
  const expected = preview?.ok ? preview.expectedCents : null;
  const gap = typeof cents === "number" && typeof expected === "number" ? cents - expected : null;
  const edited = amount !== "" || reference !== "" || note !== "";

  const save = () => {
    const found: Problems = {};
    if (!from) found.from = "Choose the first day";
    if (!to) found.to = "Choose the last day";
    if (!on) found.on = "Say when it went to the bank";
    if (!cents) found.amount = "Enter the amount deposited";
    setProblems(found);
    if (Object.keys(found).length) return;
    start(async () => {
      setError(null);
      const result = await recordDeposit({
        locationId: payouts.location.id,
        method,
        coversFrom: from,
        coversTo: to,
        depositedOn: on,
        amountCents: cents ?? null,
        reference,
        note,
      });
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onDone(`${DEPOSIT_LABEL[method]} deposit of ${formatCents(cents ?? 0)} recorded.`);
    });
  };

  const clash = preview?.ok ? preview.clash : null;

  return (
    <SidePanel
      className={styles.quiet}
      title="Record deposit"
      description={payouts.locations.length > 1 ? payouts.location.name : undefined}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
            Record deposit
          </Button>
        </>
      }
    >
      <PanelSection title="Deposit" quiet>
        <div className={styles.fields}>
          <Field label="Way of paying" error={problems.method}>
            <Select
              value={method}
              onChange={(e) => {
                const next = e.target.value as DepositMethod;
                setMethod(next);
                ask({ method: next });
              }}
            >
              {offered.map((m) => (
                <option key={m} value={m}>
                  {DEPOSIT_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <div className={styles.pair}>
            <Field label="From" error={problems.from}>
              <DateField
                value={from}
                max={today}
                today={today}
                aria-label="From"
                onChange={(value) => {
                  setFrom(value);
                  if (value && to) ask({ method, from: value, to });
                }}
              />
            </Field>
            <Field label="To" error={problems.to}>
              <DateField
                value={to}
                max={today}
                today={today}
                aria-label="To"
                onChange={(value) => {
                  setTo(value);
                  if (from && value) ask({ method, from, to: value });
                }}
              />
            </Field>
          </div>
          {clash ? (
            <p className={styles.line} data-tone="bad" role="status">
              The deposit of {formatDay(clash.depositedOn)} already covers{" "}
              {coverWords(clash.coversFrom, clash.coversTo)}.
            </p>
          ) : typeof expected === "number" ? (
            <p className={styles.line} role="status">
              Taken {formatCents(expected)}
            </p>
          ) : null}
          <div className={styles.pair}>
            <Field label="Amount" error={problems.amount}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                prefix="$"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field label="Deposited on" error={problems.on}>
              <DateField value={on} max={today} today={today} aria-label="Deposited on" onChange={setOn} />
            </Field>
          </div>
          {gap !== null && gap !== 0 && !clash ? (
            <p className={styles.line} data-tone={gap < 0 ? "bad" : undefined}>
              {gap < 0 ? `${formatCents(-gap)} short` : `${formatCents(gap)} over`}
            </p>
          ) : null}
          <Field label="Reference" error={problems.reference}>
            <Input
              autoComplete="off"
              maxLength={40}
              placeholder="Slip or batch number"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
          <Field label="Note" error={problems.note}>
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </PanelSection>
    </SidePanel>
  );
}

/** One deposit: its facts, who recorded it, and Void with a reason (a wrong one is never changed). */
export function DepositPanel({
  deposit: d,
  onClose,
  onDone,
}: {
  deposit: Deposit;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const gap = difference(d);
  const recorded = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(d.createdAt),
  );

  const confirmVoid = () => {
    if (reason.trim().length < 3) return setProblem("Say why it is voided");
    start(async () => {
      const result = await voidDeposit({ id: d.id, reason });
      if (!result.ok) return setProblem(result.error ?? "Something went wrong.");
      router.refresh();
      onDone("Deposit voided.");
    });
  };

  return (
    <SidePanel
      className={styles.quiet}
      title={`${DEPOSIT_LABEL[d.method]} deposit`}
      description={formatDay(d.depositedOn)}
      onClose={onClose}
      dismissOnBackdrop={!voiding || !reason}
      footer={
        d.voidedAt ? (
          <Button onClick={onClose}>Close</Button>
        ) : voiding ? (
          <>
            <Button onClick={() => setVoiding(false)}>Cancel</Button>
            <Button variant="danger-solid" pending={pending} pendingLabel="Voiding…" onClick={confirmVoid}>
              Void deposit
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" onClick={() => setVoiding(true)}>
              Void
            </Button>
            <Button onClick={onClose}>Close</Button>
          </>
        )
      }
    >
      <PanelSection title="Deposit" quiet>
        <dl className={styles.facts}>
          <dt>Covers</dt>
          <dd>{coverWords(d.coversFrom, d.coversTo)}</dd>
          <dt>Taken</dt>
          <dd>{formatCents(d.expectedCents)}</dd>
          <dt>Amount</dt>
          <dd>{formatCents(d.amountCents)}</dd>
          <dt>Difference</dt>
          <dd className={gap < 0 ? styles.short : undefined}>{signedCents(gap)}</dd>
          {d.reference ? (
            <>
              <dt>Reference</dt>
              <dd>{d.reference}</dd>
            </>
          ) : null}
          {d.note ? (
            <>
              <dt>Note</dt>
              <dd>{d.note}</dd>
            </>
          ) : null}
          <dt>Recorded</dt>
          <dd>
            {recorded} · {d.recordedBy}
          </dd>
          {d.voidedAt ? (
            <>
              <dt>Voided</dt>
              <dd>
                {d.voidReason} · {d.voidedBy}
              </dd>
            </>
          ) : null}
        </dl>
      </PanelSection>
      {voiding ? (
        <PanelSection title="Void" quiet>
          <Field label="Reason" error={problem}>
            <Textarea
              rows={2}
              maxLength={300}
              value={reason}
              autoFocus
              onChange={(e) => {
                setReason(e.target.value);
                setProblem(null);
              }}
            />
          </Field>
        </PanelSection>
      ) : null}
    </SidePanel>
  );
}
