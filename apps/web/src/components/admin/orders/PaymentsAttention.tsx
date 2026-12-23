import Link from "next/link";
import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import type { PaymentsAttention as Attention } from "@/lib/admin/orders";
import styles from "./orders.module.css";

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/**
 * What needs a person on the Orders page (ADR-074, defect A): refunds Stripe refused
 * or that keep failing, open chargebacks, and a payments job that stopped while card
 * payment is on. Nothing shows when all is well.
 */
export function PaymentsAttention({
  attention,
  division,
}: {
  attention: readonly Attention[];
  division: DivisionCode;
}) {
  const items = attention.flatMap((a) => a.items);
  const stalled = attention.some((a) => a.job_stalled);
  if (!items.length && !stalled) return null;
  return (
    <Notice tone="bad" title="Payments need attention">
      <ul className={styles.attention}>
        {stalled ? (
          <li>
            The payments job has not run for over five minutes, so unpaid orders are not expiring and refunds are not
            being sent. Check the setup.
          </li>
        ) : null}
        {items.map((item) => {
          const order = item.group_id ? (
            <Link href={`/${division}/orders/${item.group_id}`}>Order {item.display_number}</Link>
          ) : (
            `Order ${item.display_number}`
          );
          return (
            <li key={`${item.kind}:${item.order_id}:${item.status}:${item.amount_cents}`}>
              {order}:{" "}
              {item.kind === "refund"
                ? item.status === "failed"
                  ? `refund of ${money(item.amount_cents)} failed${item.detail ? ` (${item.detail})` : ""}. Refund the customer another way.`
                  : `refund of ${money(item.amount_cents)} not sent yet${item.detail ? ` (${item.detail})` : ""}. It keeps retrying.`
                : `chargeback of ${money(item.amount_cents)} (${item.status.replace(/_/g, " ")}). Answer it in the Stripe Dashboard.`}
            </li>
          );
        })}
      </ul>
    </Notice>
  );
}
