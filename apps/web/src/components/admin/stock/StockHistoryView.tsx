"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { Button, Money, Notice } from "@makola/ui";
import { formatChange, HISTORY_TABS, historyTab, REASON_LABEL, type StockMovement } from "@/lib/admin/stock";
import { stockActivity } from "@/lib/admin/stock-actions";
import adminStyles from "../admin.module.css";
import { useDivision } from "../useDivision";
import styles from "./stock.module.css";

/** Stock history: every change, or one kind of it by tab, newest first, 50 at a time (ADR-080, ADR-092). */
export function StockHistoryView({
  outletId,
  show,
  rows: first,
  more: firstMore,
  timeZone,
}: {
  outletId: string;
  /** The tab's `?show=` value. */
  show: string;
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
  const current = historyTab(show);

  const loadMore = () =>
    start(async () => {
      const result = await stockActivity({
        outletId,
        kind: current.kind ?? undefined,
        before: rows[rows.length - 1]?.at,
      });
      if (!result.ok) return setError(result.error);
      setRows((r) => [...r, ...result.rows]);
      setMore(result.more);
    });

  return (
    <section className={adminStyles.productsCard} aria-label="Stock history">
      <nav className={styles.tabBar} aria-label="Kind of change">
        <div className={styles.tabs}>
          {HISTORY_TABS.map((t) => (
            <Link
              key={t.slug}
              href={path(t.kind ? `/stock/history?show=${t.slug}` : "/stock/history")}
              scroll={false}
              className={styles.tab}
              aria-current={t === current ? "page" : undefined}
            >
              {t.label}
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
          {current.kind === "sale" ? null : (
            <p className={styles.emptyBody}>
              To change stock, open an item on{" "}
              <Link className={styles.inlineLink} href={path("/stock")}>
                Stock levels
              </Link>
              .
            </p>
          )}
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
                      <strong>{formatChange(m.quantity, m.unit)}</strong>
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
