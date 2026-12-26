"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ChevronDown, Search } from "lucide-react";
import { formatCents } from "@/lib/admin/assets";
import {
  clockWords,
  coverWords,
  divisionWords,
  orderWords,
  returnLabel,
  TRANSACTIONS_PER_PAGE,
  transactionsCsvRows,
  transactionsHref,
  TX_METHODS,
  TX_TYPE_LABEL,
  TX_TYPES,
  type Transactions,
  type TransactionsQuery,
  type TxMethod,
  type TxType,
} from "@/lib/admin/finance";
import { exportTransactions } from "@/lib/admin/finance-actions";
import { RANGE_PRESETS, resolveRange, toCsv, type RangeKey } from "@/lib/admin/reports";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { DateField } from "../DateField";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import { PickBar, PickCell, PickHead, usePicks } from "../Picks";
import styles from "./finance.module.css";

/**
 * Finance → Transactions (ADR-116), for the admin: every payment and refund of the chosen
 * days as one ledger, by the moment the money moved, filtered by the days, type, way of paying,
 * division and person, with one line of totals (the cards are the Overview's). Export
 * gives the ticked rows.
 */
export function TransactionsView({ data, query }: { data: Transactions; query: TransactionsQuery }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [exporting, startExport] = useTransition();
  const [choice, setChoice] = useState<RangeKey>(query.range);
  const [from, setFrom] = useState(data.from);
  const [to, setTo] = useState(data.to);
  const [search, setSearch] = useState(query.q);
  const typed = useRef(query.q);
  const today = data.location.today;
  const oneDay = data.from === data.to;
  const filtered =
    query.method !== null || query.division !== null || query.staff !== null || query.type !== null || query.q !== "";

  const picks = usePicks(
    transactionsHref({ ...query, page: 1 }),
    data.transactions.map((t) => `${t.kind}-${t.id}`),
  );

  const go = (next: Partial<TransactionsQuery>) =>
    start(() => router.replace(transactionsHref({ ...query, page: 1, ...next }), { scroll: false }));

  // The search follows typing, a moment after the last key.
  useEffect(() => {
    if (search === typed.current) return;
    const timer = setTimeout(() => {
      typed.current = search;
      go({ q: search.trim() });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const pickRange = (key: RangeKey) => {
    setChoice(key);
    if (key === "custom") return;
    if (key === "today") return go({ range: "today", from: null, to: null });
    const range = resolveRange({ range: key }, today);
    go({ range: key, from: range.from, to: range.to });
  };

  const exportCsv = () =>
    startExport(async () => {
      const result = await exportTransactions(query, [...picks.ids]);
      if (!result.ok || !result.rows) return flash(result.error ?? "The CSV could not be made.", "bad");
      const blob = new Blob([toCsv(transactionsCsvRows(result.rows))], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `makola-transactions-${data.from}-to-${data.to}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      if (result.truncated) flash("The CSV holds the newest 10,000. Choose fewer days for the rest.", "bad");
    });

  return (
    <div className={`${styles.page} ${styles.quiet}`}>
      {region}
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Transactions</h1>
      </header>

      <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Transactions">
        <PickBar picks={picks} label="Selected transactions" pending={exporting} onExport={exportCsv}>
          <form
            className={`${adminStyles.toolbar} ${styles.oneRow}`}
            role="search"
            aria-label="Filter transactions"
            onSubmit={(event) => {
              event.preventDefault();
              // Enter in the search submits too: only Custom's Show changes the days.
              if (choice === "custom" && from && to && from <= to) go({ range: "custom", from, to });
            }}
          >
            <label className={`${adminStyles.filterSearch} ${styles.search}`}>
              <Search aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search"
                aria-label="Search transactions"
                maxLength={80}
              />
            </label>
            <span className={adminStyles.filterSelect}>
              <select value={choice} aria-label="Days" onChange={(event) => pickRange(event.target.value as RangeKey)}>
                {RANGE_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            {choice === "custom" ? (
              <>
                <DateField
                  filter
                  className={styles.dateFilter}
                  aria-label="From"
                  value={from}
                  max={today}
                  today={today}
                  required
                  onChange={setFrom}
                />
                <DateField
                  filter
                  className={styles.dateFilter}
                  aria-label="To"
                  value={to}
                  min={from}
                  max={today}
                  today={today}
                  required
                  onChange={setTo}
                />
                <button type="submit" className={adminStyles.filterButton}>
                  Show
                </button>
              </>
            ) : null}
            <span className={adminStyles.filterSelect}>
              <select
                value={query.type ?? ""}
                aria-label="Type"
                onChange={(event) => go({ type: (event.target.value || null) as TxType | null })}
              >
                <option value="">Payments and refunds</option>
                {TX_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TX_TYPE_LABEL[t]}s
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className={adminStyles.filterSelect}>
              <select
                value={query.method ?? ""}
                aria-label="Way of paying"
                onChange={(event) => go({ method: (event.target.value || null) as TxMethod | null })}
              >
                <option value="">All ways of paying</option>
                {TX_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {returnLabel(m)}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            {data.divisions.length > 1 ? (
              <span className={adminStyles.filterSelect}>
                <select
                  value={query.division ?? ""}
                  aria-label="Division"
                  onChange={(event) => go({ division: event.target.value || null })}
                >
                  <option value="">Both divisions</option>
                  {data.divisions.map((d) => (
                    <option key={d.code} value={d.code}>
                      {divisionWords([d.code])}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            ) : null}
            {data.staff.length ? (
              <span className={adminStyles.filterSelect}>
                <select
                  value={query.staff ?? ""}
                  aria-label="Person"
                  onChange={(event) => go({ staff: event.target.value || null })}
                >
                  <option value="">Everyone</option>
                  {data.staff.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            ) : null}
            {filtered ? (
              <button
                type="button"
                className={adminStyles.filterButton}
                onClick={() => {
                  setSearch("");
                  typed.current = "";
                  go({ method: null, division: null, staff: null, type: null, q: "" });
                }}
              >
                Clear
              </button>
            ) : null}
          </form>
        </PickBar>

        <div className={styles.body} aria-busy={pending}>
          {data.transactions.length === 0 ? (
            <EmptyList icon={<ArrowLeftRight />}>
              {query.q
                ? `Nothing matches "${query.q}" on these days`
                : filtered
                  ? "No transactions of this kind"
                  : "No money moved on these days"}
            </EmptyList>
          ) : (
            <div className={styles.scroll}>
              <table className={`${adminStyles.table} ${styles.rows} ${styles.ledger}`} aria-label="Transactions">
                <colgroup>
                  <col className={adminStyles.colCheck} />
                  <col className={oneDay ? styles.colOrder : styles.colDay} />
                  <col className={styles.colOrder} />
                  <col className={`${styles.colDivision} ${styles.wide}`} />
                  <col className={`${styles.colType} ${styles.narrow}`} />
                  <col className={styles.colMethod} />
                  <col className={styles.wide} />
                  <col className={styles.colMoney} />
                </colgroup>
                <thead>
                  <tr>
                    <PickHead picks={picks} />
                    <th scope="col">{oneDay ? "Time" : "When"}</th>
                    <th scope="col">Order</th>
                    <th scope="col" className={styles.wide}>
                      Division
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Type
                    </th>
                    <th scope="col">Way</th>
                    <th scope="col" className={styles.wide}>
                      By
                    </th>
                    <th scope="col" className={styles.num}>
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.transactions.map((t) => (
                    <tr key={`${t.kind}-${t.id}`} data-chosen={picks.ids.has(`${t.kind}-${t.id}`) || undefined}>
                      <PickCell
                        picks={picks}
                        id={`${t.kind}-${t.id}`}
                        name={`${TX_TYPE_LABEL[t.kind]} ${orderWords(t)}`}
                      />
                      <td className={styles.num0}>
                        {oneDay
                          ? clockWords(t.at)
                          : `${coverWords(t.at.slice(0, 10), t.at.slice(0, 10))} · ${clockWords(t.at)}`}
                      </td>
                      <td>
                        {t.groupId ? (
                          <Link href={`/orders/${t.groupId}`} className={styles.orderLink}>
                            {orderWords(t)}
                          </Link>
                        ) : (
                          orderWords(t)
                        )}
                      </td>
                      <td className={`${adminStyles.muted} ${styles.wide}`}>{divisionWords(t.divisions)}</td>
                      <td className={styles.narrow}>{TX_TYPE_LABEL[t.kind]}</td>
                      <td>
                        {returnLabel(t.method)}
                        {t.reference ? (
                          <span className={`${adminStyles.muted} ${styles.narrow}`}> · {t.reference}</span>
                        ) : null}
                      </td>
                      <td className={`${adminStyles.muted} ${styles.wide} ${styles.clip}`}>
                        {t.by ?? (t.channel === "online" && t.kind === "payment" ? "Online" : "")}
                        {t.reason ? ` · ${t.reason}` : ""}
                      </td>
                      <td className={`${styles.num} ${t.amountCents < 0 ? styles.short : ""}`}>
                        {t.amountCents < 0 ? `−${formatCents(-t.amountCents)}` : formatCents(t.amountCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            page={query.page}
            size={TRANSACTIONS_PER_PAGE}
            total={data.total}
            quiet
            hrefFor={(page) => transactionsHref({ ...query, page })}
          />
        </div>
      </section>
    </div>
  );
}
