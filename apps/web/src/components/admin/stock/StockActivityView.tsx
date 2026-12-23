"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { Button, Money, Notice } from "@makola/ui";
import { ACTIVITY_KINDS, formatChange, REASON_LABEL, type ActivityKind, type StockMovement } from "@/lib/admin/stock";
import { stockActivity } from "@/lib/admin/stock-actions";
import adminStyles from "../admin.module.css";
import { useDivision } from "../useDivision";
import styles from "./stock.module.css";

/** One kind of stock change, newest first, 50 at a time (M3.7, ADR-080). */
export function StockActivityView({
  outletId,
  kind,
  rows: first,
  more: firstMore,
  timeZone,
}: {
  outletId: string;
  kind: ActivityKind;
  rows: StockMovement[];
  more: boolean;
  timeZone: string;
}) {
  const { path } = useDivision();
  const [rows, setRows] = useState(first);
  const [more, setMore] = useState(firstMore);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const current = ACTIVITY_KINDS.find((k) => k.key === kind)!;

  const loadMore = () =>
    start(async () => {
      const result = await stockActivity({ outletId, kind, before: rows[rows.length - 1]?.at });
      if (!result.ok) return setError(result.error);
      setRows((r) => [...r, ...result.rows]);
      setMore(result.more);
    });

  return (
    <section className={adminStyles.productsCard} aria-label={current.title}>
      <nav className={styles.tabBar} aria-label="Kind of change">
        <div className={styles.tabs}>
          {ACTIVITY_KINDS.map((k) => (
            <Link
              key={k.key}
              href={path(`/stock/${k.slug}`)}
              className={styles.tab}
              aria-current={k.key === kind ? "page" : undefined}
            >
              {k.label}
            </Link>
          ))}
        </div>
      </nav>
      {rows.length === 0 ? (
        <div className={adminStyles.empty}>
          <span className={adminStyles.emptyIcon} aria-hidden="true">
            <History />
          </span>
          <h2 className={adminStyles.emptyTitle}>{current.empty}</h2>
          <p className={styles.emptyBody}>
            Changes are made on{" "}
            <Link className={styles.inlineLink} href={path("/stock")}>
              Stock levels
            </Link>
            : open an item, then Receive, Adjust or Count.
          </p>
        </div>
      ) : (
        <div className={styles.scroll}>
          <table className={adminStyles.table}>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Item</th>
                <th scope="col" className={styles.num}>
                  Change
                </th>
                <th scope="col" className={styles.wide}>
                  Kind
                </th>
                <th scope="col" className={styles.wide}>
                  Details
                </th>
                <th scope="col" className={styles.wide}>
                  By
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const details = (
                  <>
                    {m.orderNumber ? `Order ${m.orderNumber}` : null}
                    {m.note ?? null}
                    {m.unitCostCents !== null ? (
                      <>
                        {m.note || m.orderNumber ? " · " : null}
                        <Money cents={m.unitCostCents} /> each
                      </>
                    ) : null}
                  </>
                );
                return (
                  <tr key={m.id}>
                    <td className={`${adminStyles.muted} ${styles.nowrap}`}>{when.format(new Date(m.at))}</td>
                    <td>
                      <span className={styles.name}>{m.name}</span>
                      {m.size ? <span className={styles.sub}>{m.size}</span> : null}
                      {/* On a phone the details and the person sit under the item. */}
                      <span className={`${styles.sub} ${styles.phone}`}>
                        {REASON_LABEL[m.reason]} · {m.who}
                      </span>
                      {m.note || m.orderNumber || m.unitCostCents !== null ? (
                        <span className={`${styles.sub} ${styles.phone}`}>{details}</span>
                      ) : null}
                    </td>
                    <td className={`${styles.num} ${m.quantity > 0 ? styles.plus : ""}`}>
                      <strong>{formatChange(m.quantity)}</strong>
                    </td>
                    <td className={styles.wide}>{REASON_LABEL[m.reason]}</td>
                    <td className={`${adminStyles.muted} ${styles.wide}`}>{details}</td>
                    <td className={`${adminStyles.muted} ${styles.nowrap} ${styles.wide}`}>{m.who}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {more ? (
        <div className={styles.more}>
          <Button pending={pending} pendingLabel="Loading…" onClick={loadMore}>
            Show more
          </Button>
        </div>
      ) : null}
    </section>
  );
}
