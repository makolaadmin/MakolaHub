"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Money, Notice } from "@makola/ui";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import {
  formatChange,
  HISTORY_TABS,
  historyTab,
  REASON_LABEL,
  stockHistoryPath,
  type HistoryTab,
  type OutletMovement,
  type StockOutlet,
} from "@/lib/admin/stock";
import { stockHistory } from "@/lib/admin/stock-actions";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import styles from "./stock.module.css";

/**
 * Stock history: every change, or one kind of it by tab, newest first, 50 at a time (ADR-080,
 * ADR-092), for the Kitchen and the Store together or one of them (ADR-093).
 */
export function StockHistoryView({
  divisions,
  outlets,
  show,
  tab,
  rows,
  more,
  timeZone,
}: {
  /** The divisions whose stock the person sees; with two, a filter and a "Sold by" column. */
  divisions: readonly DivisionCode[];
  /** The outlets the choice lists. */
  outlets: readonly StockOutlet[];
  show: Show;
  /** The tab's `?kind=` value. */
  tab: string;
  rows: OutletMovement[];
  more: boolean;
  timeZone: string;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  // The choice shows at once; its rows follow from the server.
  const [chosen, setChosen] = useOptimistic(show);
  const current = historyTab(tab);
  return (
    <section className={adminStyles.productsCard} aria-label="Stock history">
      <div className={styles.tabBar}>
        <nav className={styles.tabs} aria-label="Kind of change">
          {HISTORY_TABS.map((t) => (
            <Link
              key={t.slug}
              href={stockHistoryPath(show, t.slug)}
              scroll={false}
              className={styles.tab}
              aria-current={t === current ? "page" : undefined}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <DivisionFilter
          divisions={divisions}
          value={chosen}
          onChange={(value) =>
            start(() => {
              setChosen(value);
              router.replace(stockHistoryPath(value, tab), { scroll: false });
            })
          }
        />
      </div>
      <Changes
        key={`${show}:${tab}`}
        outlets={outlets}
        both={divisions.length > 1}
        tab={current}
        rows={rows}
        more={more}
        timeZone={timeZone}
      />
    </section>
  );
}

function Changes({
  outlets,
  both,
  tab: current,
  rows: first,
  more: firstMore,
  timeZone,
}: {
  outlets: readonly StockOutlet[];
  both: boolean;
  tab: HistoryTab;
  rows: OutletMovement[];
  more: boolean;
  timeZone: string;
}) {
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

  const loadMore = () =>
    start(async () => {
      const before = rows.at(-1)?.at;
      if (!before) return;
      const result = await stockHistory({ outlets, kind: current.kind ?? undefined, before });
      if (!result.ok) return setError(result.error);
      setError(null);
      setRows((r) => [...r, ...result.rows]);
      setMore(result.more);
    });

  return (
    <>
      {rows.length === 0 ? (
        <div className={adminStyles.empty}>
          <span className={adminStyles.emptyIcon} aria-hidden="true">
            <History />
          </span>
          <h2 className={adminStyles.emptyTitle}>{current.empty}</h2>
          {current.kind === "sale" ? null : (
            <p className={styles.emptyBody}>
              To change stock, open an item on{" "}
              <Link className={styles.inlineLink} href="/stock">
                Stock levels
              </Link>
              .
            </p>
          )}
        </div>
      ) : (
        <div className={styles.scroll}>
          <table className={`${adminStyles.table} ${styles.changes}`}>
            {/* Set widths: choosing a tab or a division changes the rows and moves no column. */}
            <colgroup>
              <col className={styles.colWhen} />
              <col />
              {both ? <col className={`${styles.colSoldBy} ${styles.wide}`} /> : null}
              <col className={styles.colChange} />
              <col className={`${styles.colKind} ${styles.wide}`} />
              <col className={styles.wide} />
              <col className={`${styles.colBy} ${styles.wide}`} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Item</th>
                {both ? (
                  <th scope="col" className={styles.wide}>
                    Sold by
                  </th>
                ) : null}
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
                        {both ? `${DIVISION_WORDS[m.division].name} · ` : null}
                        {REASON_LABEL[m.reason]} · {m.who}
                      </span>
                      {m.note || m.orderNumber || m.unitCostCents !== null ? (
                        <span className={`${styles.sub} ${styles.phone}`}>{details}</span>
                      ) : null}
                    </td>
                    {both ? (
                      <td className={`${adminStyles.muted} ${styles.wide}`}>{DIVISION_WORDS[m.division].name}</td>
                    ) : null}
                    <td className={`${styles.num} ${m.quantity > 0 ? styles.plus : ""}`}>
                      <strong>{formatChange(m.quantity, m.unit)}</strong>
                    </td>
                    <td className={styles.wide}>{REASON_LABEL[m.reason]}</td>
                    <td className={`${adminStyles.muted} ${styles.wide}`}>{details}</td>
                    <td className={`${adminStyles.muted} ${styles.wide}`}>{m.who}</td>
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
    </>
  );
}
