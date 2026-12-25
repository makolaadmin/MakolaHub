import type { DivisionCode } from "@makola/config";
import type { Show } from "./division";

/**
 * Reports (M3.4, FR-M-12, ADR-078): the shape of api.sales_report, the date ranges the
 * page offers, and the CSV export. Every figure comes from the database in integer
 * cents; the browser only formats and exports them.
 */

export interface ReportSummary {
  orders: number;
  gross_cents: number;
  discount_cents: number;
  net_cents: number;
  tax_cents: number;
  fee_cents: number;
  tip_cents: number;
  total_cents: number;
  avg_order_cents: number;
  prep_avg_seconds: number | null;
  refund_cents: number;
  total_after_refunds_cents: number;
  cancelled_count: number;
}

export interface ReportDay {
  date: string;
  orders: number;
  net_cents: number;
  tax_cents: number;
  total_cents: number;
  prep_avg_seconds: number | null;
}

/** One hour of a day, by the moment it starts (api.sales_hours_together, ADR-120). */
export interface ReportHour extends Omit<ReportDay, "date"> {
  starts_at: string;
}

export interface ReportItem {
  /** Which division sold it (ADR-093). */
  division: DivisionCode;
  product_id: string;
  variant_id: string;
  name: string;
  variant_name: string;
  quantity: number;
  gross_cents: number;
  discount_cents: number;
  net_cents: number;
  tax_cents: number;
}

export interface ReportChannel {
  channel: string;
  orders: number;
  net_cents: number;
  total_cents: number;
}

export interface ReportPayment {
  method: string;
  orders: number;
  amount_cents: number;
}

export interface ReportRefund {
  refund_id: string;
  order_ref: string;
  display_number: string;
  settled_at: string;
  kind: string;
  reason: string | null;
  amount_cents: number;
  on_completed_sale: boolean;
  /** For an item taken out of the order (ADR-090): the sales already leave it out. */
  taken_out: boolean;
  /** The divisions whose parts of the order it repaid. */
  divisions: DivisionCode[];
}

export interface ReportCashier {
  staff_id: string;
  name: string;
  orders: number;
  net_cents: number;
  total_cents: number;
  avg_order_cents: number;
}

export interface ReportCancellation {
  group_id: string;
  order_ref: string;
  display_number: string;
  channel: string;
  cancelled_at: string;
  who: string;
  who_name: string | null;
  reason: string;
  total_cents: number;
  division: DivisionCode;
}

export interface SalesReport {
  /** `id` is null when the report adds several outlets up. */
  outlet: { id: string | null; division: string; location: string; currency: string; timezone: string };
  from: string;
  to: string;
  generated_at: string;
  summary: ReportSummary;
  days: ReportDay[];
  /** The hours of the day, empty ones included, when the report is about one day; else none. */
  hours: ReportHour[];
  items: ReportItem[];
  channels: ReportChannel[];
  payments: ReportPayment[];
  refunds: {
    completed_cents: number;
    other_cents: number;
    /** Refunds for items taken out (ADR-090): not subtracted again, as the sales leave those items out. */
    taken_out_cents: number;
    count: number;
    list: ReportRefund[];
    truncated: boolean;
  };
  cashiers: ReportCashier[];
  prep: {
    count: number;
    avg_seconds: number | null;
    median_seconds: number | null;
    p90_seconds: number | null;
    max_seconds: number | null;
  };
  cancellations: {
    count: number;
    total_cents: number;
    by_who: { who: string; count: number; total_cents: number }[];
    by_reason: { reason: string; count: number; total_cents: number }[];
    list: ReportCancellation[];
    truncated: boolean;
  };
}

/* ── Date ranges ─────────────────────────────────────────────────────────── */

export const RANGE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "custom", label: "Custom" },
] as const;

/** Reports looks further back too: twelve months, a bar each (ADR-120). */
export const REPORT_PRESETS = [
  ...RANGE_PRESETS.slice(0, -1),
  { key: "12m", label: "Last 12 months" },
  { key: "custom", label: "Custom" },
] as const;

export type RangeKey = (typeof RANGE_PRESETS)[number]["key"] | "12m";

/** The database's limit: a report covers at most 367 local days. */
export const MAX_RANGE_DAYS = 367;
export const DEFAULT_RANGE: RangeKey = "7d";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" plus n calendar days, ignoring every time zone. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from one date to another (to − from). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function isDate(value: unknown): value is string {
  // A real calendar day: "2026-02-31" does not survive the round trip.
  return typeof value === "string" && DATE.test(value) && addDays(value, 0) === value;
}

export interface ResolvedRange {
  key: RangeKey;
  from: string;
  to: string;
  /** Set when a custom range was refused and the default shown instead. */
  problem: string | null;
}

/**
 * The range a request asks for, as local dates at the outlet (`today` is the outlet's
 * today). Presets end today; a custom range must run forwards, end by today and span
 * at most 367 days, or the default is shown with the reason.
 */
export function resolveRange(
  params: { range?: string | string[]; from?: string | string[]; to?: string | string[] },
  today: string,
): ResolvedRange {
  const key = typeof params.range === "string" ? params.range : undefined;
  const preset = (k: RangeKey): ResolvedRange => {
    const month = today.slice(0, 7);
    switch (k) {
      case "today":
        return { key: k, from: today, to: today, problem: null };
      case "yesterday":
        return { key: k, from: addDays(today, -1), to: addDays(today, -1), problem: null };
      case "30d":
        return { key: k, from: addDays(today, -29), to: today, problem: null };
      case "month":
        return { key: k, from: `${month}-01`, to: today, problem: null };
      case "last-month": {
        const end = addDays(`${month}-01`, -1);
        return { key: k, from: `${end.slice(0, 7)}-01`, to: end, problem: null };
      }
      case "12m": {
        // This month and the eleven before it.
        const start = new Date(`${month}-01T00:00:00Z`);
        start.setUTCMonth(start.getUTCMonth() - 11);
        return { key: k, from: start.toISOString().slice(0, 10), to: today, problem: null };
      }
      default:
        return { key: "7d", from: addDays(today, -6), to: today, problem: null };
    }
  };
  if (key === "custom" || (key === undefined && (params.from !== undefined || params.to !== undefined))) {
    const { from, to } = params;
    if (!isDate(from) || !isDate(to)) return { ...preset(DEFAULT_RANGE), problem: "Choose a start and an end day." };
    if (to < from) return { ...preset(DEFAULT_RANGE), problem: "The start day must come before the end day." };
    if (to > today) return { ...preset(DEFAULT_RANGE), problem: "A report cannot end after today." };
    if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) {
      return { ...preset(DEFAULT_RANGE), problem: "A report covers at most a year." };
    }
    return { key: "custom", from, to, problem: null };
  }
  const known = REPORT_PRESETS.some((p) => p.key === key && key !== "custom");
  return preset(known ? (key as RangeKey) : DEFAULT_RANGE);
}

/**
 * The page for a choice of division and range; `range` is its query as `resolveRange` reads it,
 * and `open` the bar opened in the chart (report-periods.ts).
 */
export function reportsPath(show: Show, range: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams();
  if (show !== "all") query.set("show", show);
  for (const key of ["range", "from", "to", "open"]) if (range[key]) query.set(key, range[key]);
  return query.size ? `/reports?${query}` : "/reports";
}

/** "Mar 7" or "Mar 7 – Mar 13, 2026" for the header line. */
export function rangeLabel(from: string, to: string): string {
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const f = new Date(`${from}T00:00:00Z`);
  const t = new Date(`${to}T00:00:00Z`);
  if (from === to) return full.format(t);
  return `${from.slice(0, 4) === to.slice(0, 4) ? day.format(f) : full.format(f)} – ${full.format(t)}`;
}

/* ── Words ───────────────────────────────────────────────────────────────── */

export const CHANNEL_LABEL: Record<string, string> = {
  online: "Online",
  pos: "Till",
  phone: "Phone",
  integration: "Integration",
};

export const METHOD_LABEL: Record<string, string> = {
  card_online: "Card online",
  card_present: "Card at the till",
  cash: "Cash",
  check: "Check",
  direct_pay: "Direct pay",
  ebt_snap: "EBT SNAP",
  other: "Other",
  unpaid: "Not paid",
};

export const WHO_LABEL: Record<string, string> = {
  customer: "Customer",
  staff: "Staff",
  device: "Kitchen display",
  system: "Automatic",
  integration: "Integration",
};

export const REFUND_KIND_LABEL: Record<string, string> = {
  staff: "By staff",
  late_payment: "Late payment",
  provider: "By the card company",
  order_change: "Order changed",
};

/** "12m 05s", "1h 02m", "45s"; a dash when there is nothing to time. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "–";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m) return `${m}m ${String(r).padStart(2, "0")}s`;
  return `${r}s`;
}

/* ── CSV ─────────────────────────────────────────────────────────────────── */

export type CsvCell = string | number | null | undefined;

/** Cents as a plain decimal ("1234" → "12.34", "-5" → "-0.05"), so spreadsheets read a number. */
export function centsToDecimal(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting with = + - @,
 * a tab or a carriage return) is prefixed with an apostrophe; names and reasons are
 * typed by people. Numbers are written as they are.
 */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Rows to CSV text (CRLF line ends, as RFC 4180). */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A safe file name: "makola-kitchen-by-item-2026-03-07-to-2026-03-13.csv". */
export function csvFileName(division: Show, tab: string, from: string, to: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `makola-${slug(division)}-${slug(tab)}-${from}-to-${to}.csv`;
}
