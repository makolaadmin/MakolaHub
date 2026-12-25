"use client";

import { Fragment, use } from "react";
import { ChefHat, Check, ReceiptText } from "lucide-react";
import { Money } from "@makola/ui";
import type { PosOrder, PosOrderGroup, PosRegisterInfo } from "@/lib/pos/types";
import type { PosTileItem } from "./PosMenuGrid";
import { paymentLabel } from "@/lib/payments";
import type { TakenPayment } from "./OrderTender";
import { CustomerFeedContext } from "./customer-feed";
import { timeOf } from "./status";
import styles from "./checkout.module.css";

export interface PaidSale {
  readonly order: PosOrder;
  /** The sale on the screen; false for an earlier order paid for now. */
  readonly fromSale: boolean;
  /** What was taken just now; an earlier order may have others. */
  readonly payments: readonly TakenPayment[];
}

/** A weighed piece counts as one; what was taken out of the order does not count. */
const countOf = (order: PosOrder) =>
  order.groups
    .flatMap((g) => (g.status === "cancelled" ? [] : g.items))
    .reduce((sum, i) => {
      const left = Number(i.quantity) - Number(i.removed_quantity ?? 0);
      return sum + (left <= 0 ? 0 : i.unit === "each" ? left : 1);
    }, 0);

/** "In the kitchen · about 15 min" */
function when(group: PosOrderGroup, info: PosRegisterInfo): string {
  const where = group.division_code === "kitchen" ? "In the kitchen" : "At the counter";
  if (group.status === "ready") return "Ready now";
  if (group.scheduled_for) return `Pickup ${timeOf(group.scheduled_for, info.location?.timezone ?? "America/Chicago")}`;
  const outlet = info.outlets.find((o) => o.id === group.division_location_id);
  return outlet ? `${where} · about ${outlet.prep_minutes_max} min` : where;
}

/**
 * After the payment (ADR-096): the change, as large as it goes, until the next customer. Scanning
 * the next item starts their sale by itself.
 */
export function ChangeScreen({
  info,
  items,
  paid,
  tabs,
  onView,
  onNext,
}: {
  info: PosRegisterInfo;
  items: readonly PosTileItem[];
  paid: PaidSale;
  tabs: React.ReactNode;
  onView: () => void;
  onNext: () => void;
}) {
  const { order, payments } = paid;
  const feed = use(CustomerFeedContext);
  const cash = payments.some((p) => p.method === "cash");
  const amount = payments.reduce((sum, p) => sum + p.amount_cents, 0);
  const change = payments.reduce((sum, p) => sum + (p.change_cents ?? 0), 0);
  const count = countOf(order);
  const waiting = order.groups.filter((g) => g.method === "pickup" && !["completed", "cancelled"].includes(g.status));

  return (
    <>
      <section className={styles.sale} aria-label={cash ? "Change" : "Paid"}>
        <div className={styles.head}>{tabs}</div>
        <div className={styles.change} role="status">
          <span>{cash ? "Change" : payments.length ? "Paid" : "Nothing to pay"}</span>
          <strong>
            <Money cents={cash ? change : amount} />
          </strong>
          <p>
            {payments.map((p, index) => (
              <Fragment key={index}>
                {index ? " · " : null}
                {paymentLabel(p.method)} <Money cents={p.amount_cents + (p.change_cents ?? 0)} />
              </Fragment>
            ))}
            {cash ? (
              <>
                {" · Total "}
                <Money cents={amount} />
              </>
            ) : null}
            {payments.length ? null : "\u00a0"}
          </p>
        </div>
      </section>

      <section className={styles.pay} aria-label="Sale paid">
        <div className={styles.paidHead}>
          <div>
            <h2>Sale {order.number}</h2>
            <p>
              {count} {count === 1 ? "item" : "items"}
            </p>
          </div>
          <span className={styles.paidChip}>
            <Check aria-hidden="true" />
            Paid
          </span>
        </div>
        {waiting.map((group) => {
          const [first, ...rest] = group.items;
          const photo = items.find((i) => i.name === first?.name)?.image_url;
          return (
            <div key={group.id} className={styles.waiting}>
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" width={56} height={56} />
              ) : (
                <span className={styles.noPhoto} aria-hidden="true">
                  <ChefHat />
                </span>
              )}
              <div>
                <strong>
                  {first?.name}
                  {rest.length ? ` + ${rest.length} more` : ""}
                </strong>
                <small>{when(group, info)}</small>
              </div>
            </div>
          );
        })}
        <button type="button" className={styles.view} onClick={onView}>
          <ReceiptText aria-hidden="true" />
          View order
        </button>
        <button
          type="button"
          className={styles.next}
          onClick={() => {
            feed.next();
            onNext();
          }}
        >
          Next customer
        </button>
      </section>
    </>
  );
}
