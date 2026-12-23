"use client";

import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, Download } from "lucide-react";
import { Money, Notice } from "@makola/ui";
import {
  RANGE_PRESETS,
  csvFileName,
  formatDuration,
  rangeLabel,
  toCsv,
  type RangeKey,
  type SalesReport,
} from "@/lib/admin/reports";
import adminStyles from "../admin.module.css";
import { DailyChart } from "./DailyChart";
import { reportTabs } from "./report-tables";
import styles from "./reports.module.css";

interface Props {
  report: SalesReport;
  range: { key: RangeKey; from: string; to: string; problem: string | null };
  today: string;
  /** The division code, for the export file name. */
  division: string;
}

/**
 * Admin → Reports (M3.4, FR-M-12, ADR-078): one range row above everything, four key
 * figures, net sales by day, the money breakdown, then tables by tab with Export CSV.
 * Sales are groups handed over in the range, on the outlet's local days.
 */
export function ReportsView({ report, range, today, division }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<RangeKey>(range.key);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [tab, setTab] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const currency = report.outlet.currency;
  const s = report.summary;
  const tabs = reportTabs(report);
  const current = tabs[tab] ?? tabs[0]!;

  const go = (query: string) => startTransition(() => router.push(`${pathname}?${query}`));

  const exportCsv = () => {
    const columns = current.columns;
    const header = columns.map((c) => c.label);
    const rows = current.rows.map((row) => columns.map((c) => c.csv(row as never)));
    const blob = new Blob([toCsv([header, ...rows])], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(division, current.label, report.from, report.to);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const moveTab = (event: React.KeyboardEvent) => {
    const last = tabs.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = tab >= last ? 0 : tab + 1;
    else if (event.key === "ArrowLeft") next = tab <= 0 ? last : tab - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={styles.report} data-pending={pending ? "" : undefined} aria-busy={pending}>
      {/* The range scopes everything below it: one row, above the figures. */}
      <form
        className={styles.rangeRow}
        aria-label="Report range"
        onSubmit={(event) => {
          event.preventDefault();
          go(`range=custom&from=${from}&to=${to}`);
        }}
      >
        <span className={adminStyles.filterSelect}>
          <select
            value={choice}
            aria-label="Range"
            onChange={(event) => {
              const key = event.target.value as RangeKey;
              setChoice(key);
              if (key !== "custom") go(`range=${key}`);
            }}
          >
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
            <label className={styles.dateField}>
              <span>From</span>
              <input type="date" value={from} max={today} required onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className={styles.dateField}>
              <span>To</span>
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                required
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
            <button type="submit" className={adminStyles.filterButton}>
              Show
            </button>
          </>
        ) : null}
        <span className={styles.rangeText}>
          {rangeLabel(report.from, report.to)} · {report.outlet.location}
        </span>
      </form>
      {range.problem ? <Notice tone="warn">{range.problem} Showing the last 7 days.</Notice> : null}

      <section className={styles.tiles} aria-label="Key figures">
        <Tile label="Net sales" value={<Money cents={s.net_cents} currency={currency} />} />
        <Tile label="Orders" value={s.orders.toLocaleString("en-US")} />
        <Tile label="Average order" value={<Money cents={s.avg_order_cents} currency={currency} />} />
        <Tile label="Average prep" value={formatDuration(s.prep_avg_seconds)} />
      </section>

      <div className={styles.split}>
        <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="chart-title">
          <h2 id="chart-title" className={styles.cardTitle}>
            Net sales by day
          </h2>
          <DailyChart days={report.days} currency={currency} />
        </section>
        <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="money-title">
          <h2 id="money-title" className={styles.cardTitle}>
            Money
          </h2>
          <dl className={styles.money}>
            <Row label="Gross sales" cents={s.gross_cents} currency={currency} />
            <Row label="Discounts" cents={s.discount_cents} currency={currency} minus />
            <Row label="Net sales" cents={s.net_cents} currency={currency} strong />
            <Row label="Tax" cents={s.tax_cents} currency={currency} />
            <Row label="Fees" cents={s.fee_cents} currency={currency} />
            <Row label="Tips" cents={s.tip_cents} currency={currency} />
            <Row label="Total taken" cents={s.total_cents} currency={currency} strong />
            <Row label="Refunds" cents={s.refund_cents} currency={currency} minus />
            <Row label="After refunds" cents={s.total_after_refunds_cents} currency={currency} strong />
          </dl>
          {report.refunds.other_cents ? (
            <p className={styles.moneyNote}>
              Also refunded on cancelled orders: <Money cents={report.refunds.other_cents} currency={currency} />
            </p>
          ) : null}
          {report.refunds.taken_out_cents ? (
            <p className={styles.moneyNote}>
              Also refunded for items taken out: <Money cents={report.refunds.taken_out_cents} currency={currency} />,
              already left out of sales
            </p>
          ) : null}
          {s.cancelled_count ? (
            <p className={styles.moneyNote}>
              {s.cancelled_count} cancelled, worth{" "}
              <Money cents={report.cancellations.total_cents} currency={currency} />, not counted as sales
            </p>
          ) : null}
        </section>
      </div>

      <section className={`${adminStyles.productsCard} ${styles.tablesCard}`} aria-label="Report tables">
        <div className={styles.tabBar}>
          <div role="tablist" aria-label="Report" className={styles.tabs} onKeyDown={moveTab}>
            {tabs.map((t, i) => (
              <button
                key={t.key}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={i === tab}
                aria-controls="report-panel"
                tabIndex={i === tab ? 0 : -1}
                className={styles.tab}
                onClick={() => setTab(i)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`${adminStyles.filterButton} ${styles.export}`}
            onClick={exportCsv}
            disabled={current.rows.length === 0}
          >
            <Download aria-hidden="true" />
            Export CSV
          </button>
        </div>
        <div id="report-panel" role="tabpanel" aria-labelledby={`tab-${current.key}`} className={styles.panel}>
          {current.note ? <p className={styles.note}>{current.note}</p> : null}
          {current.rows.length ? (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    {current.columns
                      .filter((c) => !c.csvOnly)
                      .map((c) => (
                        <th key={c.label} scope="col" data-numeric={c.numeric ? "" : undefined}>
                          {c.label}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {current.rows.map((row, i) => (
                    <tr key={i}>
                      {current.columns
                        .filter((c) => !c.csvOnly)
                        .map((c) => (
                          <td key={c.label} data-numeric={c.numeric ? "" : undefined}>
                            {c.cell(row as never)}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>{current.empty}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={styles.tile}>
      <p className={styles.tileLabel}>{label}</p>
      <p className={styles.tileValue}>{value}</p>
    </div>
  );
}

function Row({
  label,
  cents,
  currency,
  minus = false,
  strong = false,
}: {
  label: string;
  cents: number;
  currency: string;
  minus?: boolean;
  strong?: boolean;
}) {
  return (
    <div className={styles.moneyRow} data-strong={strong ? "" : undefined}>
      <dt>{label}</dt>
      <dd>
        {minus && cents ? "−" : ""}
        <Money cents={cents} currency={currency} />
      </dd>
    </div>
  );
}
