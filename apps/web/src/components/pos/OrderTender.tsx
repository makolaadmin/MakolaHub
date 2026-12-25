"use client";

import { use, useState } from "react";
import { recordPayment, type PosFailure } from "@/lib/pos/actions";
import { settle, type Tender } from "@/lib/pos/tender";
import { orderLines } from "@/lib/pos/customer-screen";
import type { PosOrder } from "@/lib/pos/types";
import { CustomerFeedContext, useCustomerPart } from "./customer-feed";
import { TenderWindow } from "./TenderWindow";

/** One payment as it was just taken, for the change to be said. */
export type TakenPayment = Pick<PosOrder["payments"][number], "method" | "amount_cents" | "change_cents">;

interface Props {
  /** The order being paid for, or null. */
  readonly order: PosOrder | null;
  readonly offline: boolean;
  /** An outlet of this till takes EBT SNAP. */
  readonly takesEbt: boolean;
  readonly onSending?: (sending: boolean) => void;
  readonly onClose: () => void;
  readonly onPaid: (order: PosOrder, payments: readonly TakenPayment[]) => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/** Pays for an order sent earlier (FR-P-09), in the same window as a sale at the counter (ADR-109). */
export function OrderTender({ order, ...rest }: Props) {
  return order ? <Paying key={order.id} order={order} {...rest} /> : null;
}

function Paying({ order, offline, takesEbt, onSending, onClose, onPaid, onFailure }: Props & { order: PosOrder }) {
  const [tenders, setTenders] = useState<readonly Tender[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is still owed now (ADR-090): the database takes exactly this amount.
  const due = order.due_cents;
  const rows =
    due === order.total_cents
      ? // The items' prices here have their tax in them.
        [{ label: "Tax included", cents: order.tax_cents }]
      : [
          { label: "Order total", cents: order.total_cents },
          { label: "Taken out or paid", cents: order.total_cents - due, kind: "savings" },
        ];
  const feed = use(CustomerFeedContext);
  useCustomerPart("earlier", { lines: orderLines(order), rows, totalCents: due });

  const accept = async (all: readonly Tender[]) => {
    setPending(true);
    onSending?.(true);
    setError(null);
    const result = await recordPayment(order.id, due, [...all]).catch((): PosFailure => ({
      ok: false,
      message: "We could not confirm the payment. Look at the order in Orders before trying again.",
    }));
    setPending(false);
    onSending?.(false);
    if (result.ok) {
      const payments = (settle(due, all) ?? []).map((p) => ({
        method: p.method,
        amount_cents: p.amount_cents,
        change_cents: p.received_cents === undefined ? null : p.received_cents - p.amount_cents,
        sent_with: p.sent_with ?? null,
      }));
      feed.thank(payments);
      onPaid(result.order, payments);
    } else if (result.locked || result.till) {
      onFailure(result);
    } else {
      setError(result.message);
    }
  };

  return (
    <TenderWindow
      open
      about={`Order ${order.number} · ${order.customer ?? "Walk-in"}`}
      rows={rows}
      totalCents={due}
      pending={pending}
      offline={offline}
      error={error}
      tenders={tenders}
      onTenders={setTenders}
      ebt={takesEbt ? { why: "EBT pays for a new sale, not for an earlier order." } : null}
      phone={order.phone}
      onTouch={() => setError(null)}
      onAccept={(all) => void accept(all)}
      onReturn={onClose}
    />
  );
}
