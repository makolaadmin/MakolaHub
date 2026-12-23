"use client";

import { TicketPercent } from "lucide-react";
import { Input, Notice } from "@makola/ui";
import { ActionButton, TotalsBox } from "@makola/ui/pos";
import { useOrder, type OrderInput } from "./useOrder";
import styles from "./register.module.css";

interface Props extends OrderInput {
  /** An item in the cart cannot be sold any more. */
  readonly unavailable: boolean;
  readonly offline: boolean;
  /** Set when this sale is paid for before it leaves (ADR-096): the button goes to Checkout. */
  readonly onCheckout: (() => void) | null;
}

/**
 * The foot of the cart (UI_UX §3.4, FR-P-08…10, FR-P-13): order note, extras, totals and Submit.
 * One tap sends the order, and what stops it is said above the totals. Groceries a walk-in takes
 * along are paid for first, so then the button opens Checkout with the same sale. It is mounted
 * while the cart has items.
 */
export function PosSubmit({ unavailable, offline, onCheckout, ...input }: Props) {
  const { details, onDetails, addon } = input;
  const order = useOrder(input);
  const { quote, needsApproval, savingNote } = order;
  return (
    <>
      {order.error ? (
        <Notice tone="bad" live>
          {order.error}
        </Notice>
      ) : null}
      {order.problems.map((p) => (
        <Notice key={p} tone="warn" live>
          {p}
        </Notice>
      ))}
      {order.quoteError ? <Notice tone="bad">{order.quoteError}</Notice> : null}
      {savingNote ? (
        <Notice tone={savingNote.tone} live>
          {savingNote.text}
        </Notice>
      ) : null}

      <div className={styles.extras}>
        <Input
          aria-label="Order note"
          placeholder="Order note"
          autoComplete="off"
          maxLength={500}
          value={details.note}
          onChange={(e) => onDetails({ note: e.target.value })}
        />
        <button
          type="button"
          className={styles.shortcut}
          aria-pressed={order.extraUsed}
          aria-label={order.canUsePoints ? "Extras: the customer can use points" : "Extras"}
          data-points={order.canUsePoints ? "" : undefined}
          onClick={order.openExtras}
        >
          <TicketPercent aria-hidden="true" />
          Extras
        </button>
      </div>

      {quote ? (
        <TotalsBox rows={order.totals} />
      ) : (
        <p className={styles.quoting}>{needsApproval ? order.lateText : "Working out the total…"}</p>
      )}
      {onCheckout ? (
        <ActionButton label="Checkout" totalCents={quote?.total_cents} onClick={onCheckout} />
      ) : (
        <ActionButton
          label={
            offline ? "No connection" : needsApproval ? "Manager approval" : addon ? `Add to ${addon.number}` : "Submit"
          }
          totalCents={quote?.total_cents}
          pending={order.placing}
          pendingLabel="Sending…"
          disabled={offline || unavailable || (!quote && !needsApproval)}
          onClick={() => order.submit()}
        />
      )}
      {order.dialogs}
    </>
  );
}
