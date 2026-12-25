"use client";

import { useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote, ChartColumn, ChevronDown, ChevronLeft, ReceiptText, ShoppingBag, Timer } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Money, Notice } from "@makola/ui";
import type { Show } from "@/lib/admin/division";
import { barsOf, parentOf, periodLabel, type Period } from "@/lib/admin/report-periods";
import {
  REPORT_PRESETS,
  csvFileName,
  formatDuration,
  rangeLabel,
  reportsPath,
  toCsv,
  type RangeKey,
  type SalesReport,
} from "@/lib/admin/reports";
import { recordExport } from "@/lib/admin/export-audit-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { DateField } from "../DateField";
import { DivisionFilter } from "../DivisionFilter";
import { EmptyList } from "../EmptyList";
import { ExportButton } from "../ExportButton";
import { Overview } from "../Overview";
import { reportTabs } from "./report-tables";
import styles from "./reports.module.css";
import { SalesChart } from "./SalesChart";
import { Pager } from "../Pager";
import { usePages } from "../usePages";

interface Props {
  report: SalesReport;
  range: { key: RangeKey; from: string; to: string; problem: string | null };
  /** What the page is about: the range, or the bar of it that was opened (ADR-120). */
  period: Period;
  today: string;
  /** The divisions whose sales the person may see; with two, a filter and a "Sold by" column. */
  divisions: readonly DivisionCode[];
  show: Show;
}

/**
 * Admin → Reports (M3.4, FR-M-12, ADR-078): the title with Export (of the open tab), one
 * range row above everything, four key figures (Admin's shared cards, ADR-117), net sales as a
 * chart, the money breakdown, then tables by tab.
 * Sales are groups handed over in the range, on the outlet's local days, of the Kitchen and the
 * Store added together or of one of them (ADR-093).
 *
 * A bar of the chart opens into its parts, a month into days and a day into hours, and the whole
 * page follows it: figures, money, tables and Export (ADR-120). The range row and the chart both
 * name the period. It is in the address, so the browser's Back steps out too.
 */
export function ReportsView({ report, range, period, today, divisions, show }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exporting, startExport] = useTransition();
  const { flash, region } = useAdminFlash();
  // The choice shows at once; its figures follow from the server.
  const [chosen, setChosen] = useOptimistic(show);
  // The bar clicked, kept lit until its parts are here.
  const [opening, setOpening] = useOptimistic<string | null>(null);
  const [choice, setChoice] = useState<RangeKey>(range.key);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [tab, setTab] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chart = useRef<HTMLDivElement>(null);
  const bars = useMemo(() => barsOf(period, report), [period, report]);
  const currency = report.outlet.currency;
  const s = report.summary;
  const tabs = reportTabs(report, divisions.length > 1);
  const current = tabs[tab] ?? tabs[0]!;
  const columns = current.columns.filter((c) => !c.csvOnly);
  const { rows: onPage, pager } = usePages<unknown>(current.rows, [current.key, report.from, report.to].join("|"));

  const parent = parentOf(period, range);
  const named = period.open === null ? rangeLabel(report.from, report.to) : periodLabel(period);
  const parentName = parent && (parent.open === null ? rangeLabel(parent.from, parent.to) : periodLabel(parent));

  const go = (query: { range: RangeKey; from?: string; to?: string }) =>
    startTransition(() => router.push(reportsPath(chosen, query), { scroll: false }));
  const choose = (value: Show) =>
    startTransition(() => {
      setChosen(value);
      // The range on screen stays, with the bar opened in it; dates typed but not shown yet do not.
      router.push(pathTo(value, period.open), { scroll: false });
    });
  const pathTo = (value: Show, open: string | null) =>
    reportsPath(value, {
      range: range.key,
      ...(range.key === "custom" ? { from: range.from, to: range.to } : {}),
      open: open ?? undefined,
    });
  const openBar = (key: string) =>
    startTransition(() => {
      setOpening(key);
      router.push(pathTo(chosen, key), { scroll: false });
    });
  const back = () => {
    if (!parent || pending) return;
    // The button may go away with this step; the chart is where the keyboard carries on.
    chart.current?.focus({ preventScroll: true });
    startTransition(() => router.push(pathTo(chosen, parent.open), { scroll: false }));
  };

  const exportCsv = () =>
    startExport(async () => {
      // Written to the audit log first; the file follows (ADR-126 §3).
      const noted = await recordExport({
        list: "reports",
        rows: current.rows.length,
        filters: { tab: current.label, from: report.from, to: report.to, show },
      });
      if (!noted.ok) return flash(noted.error, "bad");
      download();
    });
  const download = () => {
    const columns = current.columns;
    const header = columns.map((c) => c.label);
    const rows = current.rows.map((row) => columns.map((c) => c.csv(row as never)));
    const blob = new Blob([toCsv([header, ...rows])], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(divisions.length === 1 ? divisions[0]! : show, current.label, report.from, report.to);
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
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Reports</h1>
        <ExportButton onClick={exportCsv} pending={exporting} disabled={current.rows.length === 0} />
      </header>
      {region}
      <div
        className={styles.report}
        data-pending={pending ? (opening === null ? "all" : "opening") : undefined}
        aria-busy={pending}
      >
        {/* The range scopes everything below it: one row, above the figures. */}
        <form
          className={styles.rangeRow}
          aria-label="Report range"
          onSubmit={(event) => {
            event.preventDefault();
            go({ range: "custom", from, to });
          }}
        >
          <DivisionFilter divisions={divisions} all="All sales" value={chosen} onChange={choose} />
          <span className={adminStyles.filterSelect}>
            <select
              value={choice}
              aria-label="Range"
              onChange={(event) => {
                const key = event.target.value as RangeKey;
                setChoice(key);
                if (key !== "custom") go({ range: key });
              }}
            >
              {REPORT_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          {choice === "custom" ? (
            <>
              <span className={styles.dateField}>
                <span aria-hidden="true">From</span>
                <DateField
                  filter
                  aria-label="From"
                  value={from}
                  max={today}
                  today={today}
                  required
                  onChange={setFrom}
                />
              </span>
              <span className={styles.dateField}>
                <span aria-hidden="true">To</span>
                <DateField
                  filter
                  aria-label="To"
                  value={to}
                  min={from}
                  max={today}
                  today={today}
                  required
                  onChange={setTo}
                />
              </span>
              <button type="submit" className={adminStyles.filterButton}>
                Show
              </button>
            </>
          ) : null}
          <span className={styles.rangeText}>
            {named} · {report.outlet.location}
          </span>
        </form>
        {range.problem ? <Notice tone="warn">{range.problem} Showing the last 7 days.</Notice> : null}

        <Overview
          label="Key figures"
          cards={[
            {
              key: "net",
              label: "Net sales",
              value: <Money cents={s.net_cents} currency={currency} />,
              lit: true,
              tone: "neutral",
              icon: <Banknote />,
            },
            {
              key: "orders",
              label: "Orders",
              value: s.orders.toLocaleString("en-US"),
              lit: true,
              tone: "neutral",
              icon: <ReceiptText />,
            },
            {
              key: "average",
              label: "Average order",
              value: <Money cents={s.avg_order_cents} currency={currency} />,
              lit: true,
              tone: "neutral",
              icon: <ShoppingBag />,
            },
            {
              key: "prep",
              label: "Average prep",
              value: formatDuration(s.prep_avg_seconds),
              lit: true,
              tone: "neutral",
              icon: <Timer />,
            },
          ]}
        />

        <div className={styles.split}>
          <section className={`${adminStyles.productsCard} ${styles.card}`} aria-labelledby="chart-title">
            <div className={styles.chartHead}>
              <h2 id="chart-title" className={styles.cardTitle}>
                Net sales by {period.unit}
              </h2>
              {parent ? (
                <button
                  type="button"
                  className={styles.back}
                  onClick={back}
                  aria-label={`${named}. Back to ${parentName}`}
                  title={`Back to ${parentName}`}
                >
                  <ChevronLeft aria-hidden="true" />
                  {named}
                </button>
              ) : null}
            </div>
            <SalesChart
              ref={chart}
              bars={bars}
              currency={currency}
              label={`Net sales by ${period.unit}`}
              hint={[
                `Arrow keys move between ${period.unit}s.`,
                period.unit === "month" ? "Enter opens a month into its days." : "",
                period.unit === "day" ? "Enter opens a day into its hours." : "",
                parent ? `Escape goes back to ${parentName}.` : "",
                `The ${period.unit === "hour" ? "By hour" : "By day"} table below lists every value.`,
              ]
                .filter(Boolean)
                .join(" ")}
              empty={period.unit === "hour" ? "No sales on this day" : "No sales in these dates"}
              view={period.open}
              opening={opening}
              onOpen={period.unit === "hour" ? undefined : (bar) => openBar(bar.key)}
              onBack={back}
            />
            {/* Says what the page is now about, each time a bar opens or closes. */}
            <p className="sr-only" role="status">
              {named}, net sales by {period.unit}
            </p>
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
            <div className={styles.moneyNotes} data-both={divisions.length > 1 ? "" : undefined}>
              {report.refunds.other_cents ? (
                <p className={styles.moneyNote}>
                  Also refunded on cancelled orders: <Money cents={report.refunds.other_cents} currency={currency} />
                </p>
              ) : null}
              {report.refunds.taken_out_cents ? (
                <p className={styles.moneyNote}>
                  Also refunded for items taken out:{" "}
                  <Money cents={report.refunds.taken_out_cents} currency={currency} />, already left out of sales
                </p>
              ) : null}
              {s.cancelled_count ? (
                <p className={styles.moneyNote}>
                  {s.cancelled_count} cancelled, worth{" "}
                  <Money cents={report.cancellations.total_cents} currency={currency} />, not counted as sales
                </p>
              ) : null}
            </div>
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
          </div>
          <div id="report-panel" role="tabpanel" aria-labelledby={`tab-${current.key}`} className={styles.panel}>
            {current.note ? <p className={styles.note}>{current.note}</p> : null}
            {current.rows.length ? (
              <div className={styles.scroll}>
                <table className={styles.table} data-wide={columns.length > 6 ? "" : undefined}>
                  <colgroup>
                    {columns.map((c) => (
                      <col key={c.label} style={c.width ? { width: `${c.width}%` } : undefined} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      {columns.map((c) => (
                        <th key={c.label} scope="col" data-numeric={c.numeric ? "" : undefined}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {onPage.map((row, i) => (
                      <tr key={i}>
                        {columns.map((c) => (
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
              <EmptyList icon={<ChartColumn />}>{current.empty}</EmptyList>
            )}
            <Pager {...pager} quiet />
          </div>
        </section>
      </div>
    </>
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
