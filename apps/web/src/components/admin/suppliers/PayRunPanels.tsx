"use client";

import { useState, useTransition } from "react";
import { formatCents, toCents } from "@makola/domain";
import { Badge, Button, Field, Input, Money, Select } from "@makola/ui";
import { newId, parseMoney, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/lib/admin/deliveries";
import { checkPickedUp, paySuppliers } from "@/lib/admin/delivery-actions";
import type { DeliveryActionResult } from "@/lib/admin/delivery-request";
import { spread, type OwedSupplier, type WaitingCheck } from "@/lib/admin/pay-run";
import adminStyles from "../admin.module.css";
import { DateField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./pay-run.module.css";

type Problems = Partial<Record<string, string>>;

/** Saves, puts a refusal at its field, or else beside the buttons. */
function useSave(onSaved: (message: string) => void) {
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return {
    problems,
    error,
    pending,
    clear: (field: string) => setProblems((now) => ({ ...now, [field]: undefined })),
    save: (found: Problems, send: () => Promise<DeliveryActionResult>, message: string) => {
      setError(null);
      setProblems(found);
      if (Object.values(found).some(Boolean)) return;
      start(async () => {
        const result = await send();
        if (!result.ok) {
          if (result.field) setProblems({ [result.field]: result.error });
          else setError(result.error ?? "Something went wrong.");
          return;
        }
        onSaved(message);
      });
    },
  };
}

/**
 * Pay (ADR-134): one payment, mostly one check, for the supplier's invoices ticked here. It is
 * spread over them oldest first, and each shows its part. An invoice with no total gets one
 * typed from the paper. A payment is a record: no money moves.
 */
export function PayPanel({
  supplier,
  timeZone,
  onClose,
  onSaved,
}: {
  supplier: OwedSupplier;
  timeZone: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { problems, error, pending, clear, save } = useSave(onSaved);
  const [id] = useState(newId);
  const [today] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()));
  const [picked, setPicked] = useState(() => new Set(supplier.invoices.map((i) => i.id)));
  const [totals, setTotals] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("check");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });

  const rows = supplier.invoices.map((invoice) => {
    const typed = invoice.totalCents === null ? parseMoney(totals[invoice.id] ?? "") : invoice.totalCents;
    const total = typed === undefined ? null : typed;
    return { invoice, total, left: total === null ? null : Math.max(0, total - invoice.paidCents) };
  });
  const chosen = rows.filter((r) => picked.has(r.invoice.id));
  const owed = chosen.reduce((sum, r) => sum + (r.left ?? 0), 0);
  // Until it is typed, the amount is what the ticked invoices leave.
  const amountCents = amount === null ? owed : parseMoney(amount);
  const parts = spread(
    amountCents ?? 0,
    chosen.map((r) => ({ id: r.invoice.id, receivedAt: r.invoice.receivedAt, leftCents: r.left ?? 0 })),
  );

  const submit = () => {
    const found: Problems = {};
    if (chosen.length === 0) found.invoices = "Tick the invoices this pays";
    for (const r of chosen) if (r.total === null) found[r.invoice.id] = "Enter its total";
    if (!amountCents) found.amount = "Enter what was paid";
    else if (amountCents > owed) found.amount = "This is more than is owed";
    if (method === "check" && !reference.trim()) found.reference = "Enter the check number";
    save(
      found,
      () =>
        paySuppliers({
          id,
          supplierId: supplier.id,
          amountCents: amountCents!,
          method,
          paidOn,
          reference,
          invoices: chosen.map((r) => ({ id: r.invoice.id, totalCents: r.total! })),
        }),
      `${formatCents(toCents(amountCents ?? 0))} paid to ${supplier.name}.${method === "check" ? " The check waits for pickup." : ""}`,
    );
  };

  return (
    <SidePanel
      title={`Pay ${supplier.name}`}
      description={
        <>
          <Money cents={owed} /> on {chosen.length === 1 ? "1 invoice" : `${chosen.length} invoices`}
        </>
      }
      onClose={onClose}
      unsaved="typed"
      error={error}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={submit}>
            Save payment
          </Button>
        </>
      }
    >
      <PanelSection title="Invoices">
        <ul className={styles.picks} aria-label="Invoices this pays">
          {rows.map(({ invoice, left }) => {
            const on = picked.has(invoice.id);
            const part = parts.get(invoice.id);
            const label = `${day.format(new Date(invoice.receivedAt))} · ${invoice.invoiceNumber ?? "No number"}`;
            return (
              <li key={invoice.id} data-off={on ? undefined : ""}>
                <label className={styles.pick}>
                  <input
                    type="checkbox"
                    className={adminStyles.check}
                    checked={on}
                    onChange={() => {
                      const next = new Set(picked);
                      if (on) next.delete(invoice.id);
                      else next.add(invoice.id);
                      setPicked(next);
                      clear("invoices");
                    }}
                  />
                  <span>
                    {label}
                    <small>
                      {invoice.hasInvoice ? null : <Badge tone="warn">Invoice missing</Badge>}
                      {on && part !== undefined && left !== null && part < left ? (
                        <span>
                          Pays <Money cents={part} /> of it
                        </span>
                      ) : null}
                    </small>
                  </span>
                </label>
                {invoice.totalCents === null ? (
                  <Field label="Total" error={problems[invoice.id]} className={styles.total}>
                    <Input
                      aria-label={`Total, ${label}`}
                      prefix="$"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={totals[invoice.id] ?? ""}
                      onChange={(e) => {
                        setTotals({ ...totals, [invoice.id]: e.target.value });
                        clear(invoice.id);
                      }}
                    />
                  </Field>
                ) : (
                  <span className={styles.left}>
                    <Money cents={left ?? 0} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {problems.invoices ? (
          <p className={styles.problem} role="alert">
            {problems.invoices}
          </p>
        ) : null}
      </PanelSection>

      <PanelSection title="Payment">
        <div className={styles.pair}>
          <Field label="Amount paid" required error={problems.amount}>
            <Input
              prefix="$"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount ?? (owed ? (owed / 100).toFixed(2) : "")}
              onChange={(e) => {
                setAmount(e.target.value);
                clear("amount");
              }}
            />
          </Field>
          <Field label="Paid by" required error={problems.method}>
            <Select
              value={method}
              onChange={(e) => {
                setMethod(e.target.value as PaymentMethod);
                clear("method");
                clear("reference");
              }}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={method === "check" ? "Check number" : "Reference"}
            required={method === "check"}
            error={problems.reference}
          >
            <Input
              maxLength={80}
              autoComplete="off"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                clear("reference");
              }}
            />
          </Field>
          <Field label="Paid on" required error={problems.paid_on}>
            <DateField value={paidOn} onChange={setPaidOn} max={today} today={today} required aria-label="Paid on" />
          </Field>
        </div>
      </PanelSection>
    </SidePanel>
  );
}

/** Picked up (ADR-134): who took a check kept at the shop for its supplier. */
export function PickupPanel({
  check,
  canPay,
  onClose,
  onSaved,
}: {
  check: WaitingCheck;
  canPay: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { problems, error, pending, clear, save } = useSave(onSaved);
  const [name, setName] = useState("");
  const number = check.reference ? `Check ${check.reference}` : "The check";
  return (
    <SidePanel
      title={`${number} picked up`}
      description={
        <>
          {check.supplier}
          {canPay && check.amountCents !== null ? (
            <>
              {" · "}
              <Money cents={check.amountCents} />
            </>
          ) : null}
        </>
      }
      onClose={onClose}
      unsaved={Boolean(name)}
      error={error}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            pending={pending}
            pendingLabel="Saving…"
            onClick={() =>
              save(
                name.trim() ? {} : { name: "Say who took it" },
                () => checkPickedUp({ id: check.id, name }),
                `${number} for ${check.supplier} was picked up.`,
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <PanelSection title="Handed over" quiet>
        <Field label="Who took it" required error={problems.name} hint="Their name, or Mailed">
          <Input
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clear("name");
            }}
          />
        </Field>
      </PanelSection>
    </SidePanel>
  );
}
