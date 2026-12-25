import type { ReactNode } from "react";
import type { DivisionCode } from "@makola/config";
import { Money } from "@makola/ui";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { hourWords } from "@/lib/admin/report-periods";
import {
  CHANNEL_LABEL,
  METHOD_LABEL,
  REFUND_KIND_LABEL,
  WHO_LABEL,
  centsToDecimal,
  formatDuration,
  type CsvCell,
  type ReportDay,
  type ReportHour,
  type SalesReport,
} from "@/lib/admin/reports";

/**
 * The report's tabs. Each column gives its table cell and its CSV cell from the same
 * row, so the export always matches what the table shows (money in the CSV is a plain
 * decimal in the report's currency).
 */
export interface Column<Row> {
  label: string;
  numeric?: boolean;
  /** Percent of the table. The layout is fixed, so columns stay put when the rows change. */
  width?: number;
  /** Only in the CSV (a raw figure behind a formatted cell). */
  csvOnly?: boolean;
  cell: (row: Row) => ReactNode;
  csv: (row: Row) => CsvCell;
}

export interface TabTable<Row = unknown> {
  key: string;
  label: string;
  rows: Row[];
  columns: Column<Row>[];
  empty: string;
  note?: string;
}

function money(currency: string) {
  return function cell(cents: number) {
    return <Money cents={cents} currency={currency} />;
  };
}
function minus(currency: string) {
  return function cell(cents: number) {
    return cents ? (
      <>
        −<Money cents={cents} currency={currency} />
      </>
    ) : (
      <Money cents={0} currency={currency} />
    );
  };
}

/** A refund's sale: taken out of the order (ADR-090), or on a completed or cancelled part. */
function saleLabel(r: SalesReport["refunds"]["list"][number]): string {
  return r.taken_out ? "Item taken out" : r.on_completed_sale ? "Completed" : "Cancelled";
}

/** "Kitchen", or "Kitchen and Store" for a refund over both parts of an order. */
function soldBy<Row>(both: boolean, width: number, of: (row: Row) => readonly DivisionCode[]): Column<Row>[] {
  const names = (row: Row) =>
    of(row)
      .map((d) => DIVISION_WORDS[d].name)
      .join(" and ");
  return both ? [{ label: "Sold by", width, cell: names, csv: names }] : [];
}

/** `both`: the person sees the Kitchen and the Store, so rows of one division say whose they are (ADR-093). */
export function reportTabs(report: SalesReport, both: boolean): TabTable[] {
  const m = money(report.outlet.currency);
  const neg = minus(report.outlet.currency);
  const d = (cents: number) => centsToDecimal(cents);
  const tz = report.outlet.timezone;
  const when = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  });
  const whenCsv = (iso: string) =>
    new Intl.DateTimeFormat("sv-SE", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: tz,
    }).format(new Date(iso));
  const dayLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  const tabs: TabTable<never>[] = [];
  const add = <Row,>(tab: TabTable<Row>) => tabs.push(tab as unknown as TabTable<never>);

  const figures: Column<Omit<ReportDay, "date">>[] = [
    { label: "Orders", numeric: true, cell: (r) => r.orders, csv: (r) => r.orders },
    { label: "Net sales", numeric: true, cell: (r) => m(r.net_cents), csv: (r) => d(r.net_cents) },
    { label: "Tax", numeric: true, cell: (r) => m(r.tax_cents), csv: (r) => d(r.tax_cents) },
    { label: "Total taken", numeric: true, cell: (r) => m(r.total_cents), csv: (r) => d(r.total_cents) },
    {
      label: "Average prep",
      width: 20,
      numeric: true,
      cell: (r) => formatDuration(r.prep_avg_seconds),
      csv: (r) => r.prep_avg_seconds,
    },
  ];
  const counting = both ? "An order with a Kitchen and a Store part counts once in All." : undefined;
  if (report.hours.length) {
    // One day: its hours, in the shop's own time (ADR-120).
    const words = hourWords(report.hours, tz);
    add<ReportHour & { span: string }>({
      key: "by-hour",
      label: "By hour",
      rows: report.hours.map((h, i) => ({ ...h, span: words[i]!.span })),
      empty: "No hours in this day",
      note: counting,
      columns: [{ label: "Hour", width: 20, cell: (r) => r.span, csv: (r) => `${report.from} ${r.span}` }, ...figures],
    });
  } else {
    add<ReportDay>({
      key: "by-day",
      label: "By day",
      rows: report.days,
      empty: "No days in this range",
      note: counting,
      columns: [
        { label: "Day", width: 18, cell: (r) => dayLabel.format(new Date(`${r.date}T00:00:00Z`)), csv: (r) => r.date },
        ...figures,
      ],
    });
  }
  add({
    key: "by-item",
    label: "By item",
    rows: report.items,
    empty: "Nothing was sold in this range",
    note: "Discounts include each item's share of order discounts.",
    columns: [
      { label: "Item", width: 22, cell: (r) => r.name, csv: (r) => r.name },
      { label: "Size", width: 11, cell: (r) => r.variant_name, csv: (r) => r.variant_name },
      ...soldBy<SalesReport["items"][number]>(both, 11.5, (r) => [r.division]),
      { label: "Sold", width: 8, numeric: true, cell: (r) => Number(r.quantity), csv: (r) => Number(r.quantity) },
      { label: "Gross", numeric: true, cell: (r) => m(r.gross_cents), csv: (r) => d(r.gross_cents) },
      {
        label: "Discounts",
        width: 13.5,
        numeric: true,
        cell: (r) => neg(r.discount_cents),
        csv: (r) => d(r.discount_cents),
      },
      { label: "Net sales", numeric: true, cell: (r) => m(r.net_cents), csv: (r) => d(r.net_cents) },
      { label: "Tax", numeric: true, cell: (r) => m(r.tax_cents), csv: (r) => d(r.tax_cents) },
    ],
  });
  add({
    key: "by-channel",
    label: "By channel",
    rows: report.channels,
    empty: "No sales in this range",
    columns: [
      {
        label: "Channel",
        cell: (r) => CHANNEL_LABEL[r.channel] ?? r.channel,
        csv: (r) => CHANNEL_LABEL[r.channel] ?? r.channel,
      },
      { label: "Orders", numeric: true, cell: (r) => r.orders, csv: (r) => r.orders },
      { label: "Net sales", numeric: true, cell: (r) => m(r.net_cents), csv: (r) => d(r.net_cents) },
      { label: "Total taken", numeric: true, cell: (r) => m(r.total_cents), csv: (r) => d(r.total_cents) },
    ],
  });
  add({
    key: "payments",
    label: "Payments",
    rows: report.payments,
    empty: "No sales in this range",
    note: "How the sales in this range were paid. A payment for both parts of an order is split by order value.",
    columns: [
      {
        label: "Method",
        cell: (r) => METHOD_LABEL[r.method] ?? r.method,
        csv: (r) => METHOD_LABEL[r.method] ?? r.method,
      },
      { label: "Orders", numeric: true, cell: (r) => r.orders, csv: (r) => r.orders },
      { label: "Amount", numeric: true, cell: (r) => m(r.amount_cents), csv: (r) => d(r.amount_cents) },
    ],
  });
  add({
    key: "refunds",
    label: "Refunds",
    rows: report.refunds.list,
    empty: "No refunds settled in this range",
    note: report.refunds.truncated
      ? "The latest 200 refunds. Totals above count them all."
      : "Refunds settled in this range. A refund for both parts of an order is split by order value.",
    columns: [
      {
        label: "Settled",
        width: 17,
        cell: (r) => when.format(new Date(r.settled_at)),
        csv: (r) => whenCsv(r.settled_at),
      },
      { label: "Order", width: 10, cell: (r) => r.display_number, csv: (r) => r.order_ref },
      ...soldBy<SalesReport["refunds"]["list"][number]>(both, 15, (r) => r.divisions),
      {
        label: "Sale",
        cell: (r) => saleLabel(r),
        csv: (r) => saleLabel(r),
      },
      {
        label: "Type",
        cell: (r) => REFUND_KIND_LABEL[r.kind] ?? r.kind,
        csv: (r) => REFUND_KIND_LABEL[r.kind] ?? r.kind,
      },
      { label: "Reason", width: 19, cell: (r) => r.reason ?? "–", csv: (r) => r.reason },
      { label: "Amount", numeric: true, cell: (r) => m(r.amount_cents), csv: (r) => d(r.amount_cents) },
    ],
  });
  add({
    key: "cashiers",
    label: "Cashiers",
    rows: report.cashiers,
    empty: "No till sales in this range",
    note: "Till sales by the staff member who rang them up.",
    columns: [
      { label: "Cashier", cell: (r) => r.name, csv: (r) => r.name },
      { label: "Orders", numeric: true, cell: (r) => r.orders, csv: (r) => r.orders },
      { label: "Net sales", numeric: true, cell: (r) => m(r.net_cents), csv: (r) => d(r.net_cents) },
      { label: "Total taken", numeric: true, cell: (r) => m(r.total_cents), csv: (r) => d(r.total_cents) },
      { label: "Average order", numeric: true, cell: (r) => m(r.avg_order_cents), csv: (r) => d(r.avg_order_cents) },
    ],
  });
  const prep = report.prep;
  add({
    key: "prep-time",
    label: "Prep time",
    rows: prep.count
      ? [
          { label: "Orders timed", value: String(prep.count), seconds: null },
          { label: "Average", value: formatDuration(prep.avg_seconds), seconds: prep.avg_seconds },
          { label: "Median", value: formatDuration(prep.median_seconds), seconds: prep.median_seconds },
          { label: "9 in 10 ready within", value: formatDuration(prep.p90_seconds), seconds: prep.p90_seconds },
          { label: "Longest", value: formatDuration(prep.max_seconds), seconds: prep.max_seconds },
        ]
      : [],
    empty: "No orders were timed in this range",
    note: "From accepted to ready, for orders handed over in this range.",
    columns: [
      { label: "Measure", cell: (r) => r.label, csv: (r) => r.label },
      { label: "Value", numeric: true, cell: (r) => r.value, csv: (r) => r.value },
      { label: "Seconds", csvOnly: true, cell: () => null, csv: (r) => r.seconds },
    ],
  });
  const c = report.cancellations;
  add({
    key: "cancellations",
    label: "Cancellations",
    rows: c.list,
    empty: "Nothing was cancelled in this range",
    note: [
      c.by_who.map((w) => `${WHO_LABEL[w.who] ?? w.who} ${w.count}`).join(" · "),
      c.truncated ? "The latest 200 are listed." : "",
    ]
      .filter(Boolean)
      .join(". "),
    columns: [
      {
        label: "Cancelled",
        width: 17,
        cell: (r) => when.format(new Date(r.cancelled_at)),
        csv: (r) => whenCsv(r.cancelled_at),
      },
      { label: "Order", width: 10, cell: (r) => r.display_number, csv: (r) => r.order_ref },
      ...soldBy<SalesReport["cancellations"]["list"][number]>(both, 12, (r) => [r.division]),
      {
        label: "Channel",
        cell: (r) => CHANNEL_LABEL[r.channel] ?? r.channel,
        csv: (r) => CHANNEL_LABEL[r.channel] ?? r.channel,
      },
      {
        label: "By",
        cell: (r) => r.who_name ?? WHO_LABEL[r.who] ?? r.who,
        csv: (r) => r.who_name ?? WHO_LABEL[r.who] ?? r.who,
      },
      { label: "Reason", width: 19, cell: (r) => r.reason, csv: (r) => r.reason },
      { label: "Value", numeric: true, cell: (r) => m(r.total_cents), csv: (r) => d(r.total_cents) },
    ],
  });
  return tabs as unknown as TabTable[];
}
