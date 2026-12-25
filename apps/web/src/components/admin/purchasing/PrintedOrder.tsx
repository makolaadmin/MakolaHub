"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { formatCents, toCents } from "@makola/domain";
import {
  costText,
  dayText,
  lineCents,
  orderCents,
  type OrderSender,
  type PurchaseOrder,
} from "@/lib/admin/purchase-orders";
import { formatQuantity } from "@/lib/admin/stock";
import styles from "./orders.module.css";

const dollars = (cents: number) => formatCents(toCents(cents));

/** The order as the supplier gets it, on paper or as a PDF: only there when the page is printed (ADR-115). */
export function PrintedOrder({ order, sender, date }: { order: PurchaseOrder; sender: OrderSender; date: string }) {
  // Beside the page, not in it, so the page can be left out of the print: the browser's part.
  const here = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  if (!here) return null;
  const priced = order.lines.some((l) => l.unitCostCents !== null);
  const total = orderCents(order.lines);
  const { supplier } = order;
  return createPortal(
    <article className={styles.paper} aria-hidden="true">
      <header>
        <h1>Purchase order</h1>
        <p>
          {order.number}
          {"\n"}
          {date}
        </p>
      </header>
      <div className={styles.sides}>
        <section>
          <h2>From</h2>
          <p>{[sender.name, sender.address, sender.phone].filter(Boolean).join("\n")}</p>
        </section>
        <section>
          <h2>To</h2>
          <p>
            {[
              supplier.name,
              supplier.contactName,
              supplier.phone,
              supplier.email,
              supplier.accountNumber && `Account ${supplier.accountNumber}`,
            ]
              .filter(Boolean)
              .join("\n")}
          </p>
        </section>
        {order.expectedOn ? (
          <section>
            <h2>Wanted by</h2>
            <p>{dayText(order.expectedOn)}</p>
          </section>
        ) : null}
      </div>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Quantity</th>
            {priced ? (
              <>
                <th>Cost</th>
                <th>Total</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {order.lines.map((l) => (
            <tr key={l.id}>
              <td>{[l.name, l.size].filter(Boolean).join(", ")}</td>
              <td>{formatQuantity(l.quantity, l.unit)}</td>
              {priced ? (
                <>
                  <td>{l.unitCostCents === null ? "" : costText(l.unitCostCents, l.unit)}</td>
                  <td>{l.unitCostCents === null ? "" : dollars(lineCents(l.quantity, l.unitCostCents))}</td>
                </>
              ) : null}
            </tr>
          ))}
        </tbody>
        {total === null ? null : (
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td>{dollars(total)}</td>
            </tr>
          </tfoot>
        )}
      </table>
      {order.note ? (
        <section className={styles.paperNote}>
          <h2>Note</h2>
          <p>{order.note}</p>
        </section>
      ) : null}
    </article>,
    document.body,
  );
}
