"use client";

import { useState } from "react";
import { Banknote, CreditCard } from "lucide-react";
import { Button, Dialog, Field, Input, Money, Notice, SegmentedControl } from "@makola/ui";
import { recordPayment, type PosFailure } from "@/lib/pos/actions";
import type { PosOrder } from "@/lib/pos/types";
import styles from "./register.module.css";

interface Props {
  readonly order: PosOrder | null;
  readonly onClose: () => void;
  readonly onPaid: (order: PosOrder, changeCents: number | null) => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/** Cents from "12.5", "$12.50" or "12"; null when not an amount. */
function toCents(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, "");
  if (!/^\d{1,5}(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

function quickAmounts(due: number): number[] {
  const set = new Set<number>([due]);
  for (const step of [500, 1000, 2000, 5000]) set.add(Math.ceil(due / step) * step);
  return [...set]
    .filter((v) => v >= due)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

/**
 * Take payment at the counter (FR-P-09): the whole amount still owed, in cash
 * (with the amount received and the change) or by card on the counter terminal.
 * The database records it against the till.
 */
export function PosPayment({ order, onClose, onPaid, onFailure }: Props) {
  return (
    <Dialog open={order !== null} onClose={onClose} title="Take payment" size="md">
      {order ? <Body key={order.id} order={order} onPaid={onPaid} onFailure={onFailure} onClose={onClose} /> : null}
    </Dialog>
  );
}

function Body({ order, onPaid, onFailure, onClose }: { order: PosOrder } & Omit<Props, "order">) {
  // What is still owed now (ADR-090): the database takes exactly this amount.
  const due = order.due_cents;
  const [method, setMethod] = useState<"cash" | "card_present">("cash");
  const [received, setReceived] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const receivedCents = toCents(received);
  const change = receivedCents !== null ? receivedCents - due : null;
  const cashOk = receivedCents !== null && receivedCents >= due;

  const submit = async () => {
    setPending(true);
    setError(null);
    const result = await recordPayment(order.id, method, due, method === "cash" ? receivedCents : null).catch(
      (): PosFailure => ({ ok: false, message: "No connection. The payment was not recorded." }),
    );
    setPending(false);
    if (result.ok) {
      onPaid(result.order, result.changeCents ?? null);
      return;
    }
    const failure: PosFailure = result;
    if (failure.locked || failure.till) onFailure(failure);
    else setError(failure.message);
  };

  return (
    <div className={styles.tender}>
      <p className={styles.hint}>
        Order {order.number} · Amount due{" "}
        <strong>
          <Money cents={due} />
        </strong>
      </p>
      <SegmentedControl
        label="Payment method"
        value={method}
        onChange={setMethod}
        options={[
          { value: "cash", label: "Cash", icon: <Banknote /> },
          { value: "card_present", label: "Card", icon: <CreditCard /> },
        ]}
      />
      {method === "cash" ? (
        <>
          <Field label="Cash received" required error={received && !cashOk ? "Less than the amount due." : undefined}>
            <Input
              inputMode="decimal"
              prefix="$"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className={styles.quick}>
            {quickAmounts(due).map((cents) => (
              <Button key={cents} size="sm" onClick={() => setReceived((cents / 100).toFixed(2))}>
                {cents === due ? "Exact" : <Money cents={cents} />}
              </Button>
            ))}
          </div>
          {cashOk && change !== null ? (
            <p className={styles.change} role="status">
              Change <Money cents={change} />
            </p>
          ) : null}
        </>
      ) : (
        <p className={styles.hint}>Charge the card on the counter terminal first, then record it here.</p>
      )}
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
      <div className={styles.quick}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          pending={pending}
          disabled={method === "cash" && !cashOk}
          onClick={() => void submit()}
        >
          {method === "cash" ? "Record cash payment" : "Record card payment"}
        </Button>
      </div>
    </div>
  );
}
