/**
 * Finance (ADR-113), for the admin only: what the till took and what reached the bank. Pure
 * shapes, words and addresses, shared by the server, the actions and the pages; unit-tested.
 */

import { formatCents, formatDay } from "./assets";
import { RANGE_PRESETS, type CsvCell, type RangeKey } from "./reports";

/** The ways of paying that reach the bank by hand, in the till's order. */
export const DEPOSIT_METHODS = ["cash", "card_present", "check", "direct_pay", "ebt_snap"] as const;
export type DepositMethod = (typeof DEPOSIT_METHODS)[number];

/** As a deposit names them: the card machine settles by itself, checks go in a bundle. */
export const DEPOSIT_LABEL: Record<DepositMethod, string> = {
  cash: "Cash",
  card_present: "Card machine",
  check: "Checks",
  direct_pay: "Direct pay",
  ebt_snap: "EBT SNAP",
};

export const isDepositMethod = (value: unknown): value is DepositMethod =>
  typeof value === "string" && (DEPOSIT_METHODS as readonly string[]).includes(value);

export interface PayoutMethod {
  readonly method: DepositMethod;
  /** Taken on days no deposit covers yet. */
  readonly waitingCents: number;
  readonly waitingFrom: string | null;
  readonly coveredTo: string | null;
  readonly monthCents: number;
}

export interface Deposit {
  readonly id: string;
  readonly method: DepositMethod;
  readonly coversFrom: string;
  readonly coversTo: string;
  readonly depositedOn: string;
  readonly amountCents: number;
  /** What the till took on its days, as it stands now. */
  readonly expectedCents: number;
  readonly reference: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly recordedBy: string;
  readonly voidedAt: string | null;
  readonly voidedBy: string | null;
  readonly voidReason: string | null;
}

export interface Payouts {
  readonly location: { readonly id: string; readonly name: string; readonly today: string };
  readonly locations: readonly { readonly id: string; readonly name: string }[];
  readonly methods: readonly PayoutMethod[];
  readonly deposits: readonly Deposit[];
  readonly total: number;
}

export const PAYOUTS_PER_PAGE = 25;

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const opt = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as Raw[]) : []);

export function toPayouts(raw: unknown): Payouts {
  const r = (raw ?? {}) as Raw;
  const location = (r.location ?? {}) as Raw;
  return {
    location: { id: str(location.id), name: str(location.name), today: str(location.today) },
    locations: list(r.locations).map((l) => ({ id: str(l.id), name: str(l.name) })),
    methods: list(r.methods)
      .filter((m) => isDepositMethod(m.method))
      .map((m) => ({
        method: m.method as DepositMethod,
        waitingCents: num(m.waiting_cents),
        waitingFrom: opt(m.waiting_from),
        coveredTo: opt(m.covered_to),
        monthCents: num(m.month_cents),
      })),
    deposits: list(r.deposits)
      .filter((d) => isDepositMethod(d.method))
      .map((d) => ({
        id: str(d.id),
        method: d.method as DepositMethod,
        coversFrom: str(d.covers_from),
        coversTo: str(d.covers_to),
        depositedOn: str(d.deposited_on),
        amountCents: num(d.amount_cents),
        expectedCents: num(d.expected_cents),
        reference: opt(d.reference),
        note: opt(d.note),
        createdAt: str(d.created_at),
        recordedBy: str(d.recorded_by),
        voidedAt: opt(d.voided_at),
        voidedBy: opt(d.voided_by),
        voidReason: opt(d.void_reason),
      })),
    total: num(r.total),
  };
}

// ── The address ─────────────────────────────────────────────────────────────────────────────
export interface PayoutsQuery {
  readonly method: DepositMethod | null;
  readonly page: number;
}

type Params = Record<string, string | string[] | undefined>;
const one = (params: Params, key: string) => {
  const v = params[key];
  return typeof v === "string" ? v : "";
};

export function parsePayoutsQuery(params: Params): PayoutsQuery {
  const method = one(params, "method");
  const page = Number(one(params, "page"));
  return {
    method: isDepositMethod(method) ? method : null,
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

export function payoutsHref(query: PayoutsQuery): string {
  const params = new URLSearchParams();
  if (query.method) params.set("method", query.method);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/payouts?${search}` : "/payouts";
}

// ── Words ───────────────────────────────────────────────────────────────────────────────────
const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const short = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));

/** The days a deposit covers: "Dec 20", "Dec 20 – 23", "Dec 30 – Jan 2, 2027". */
export function coverWords(from: string, to: string): string {
  if (!from || !to) return "";
  if (from === to) return short(from);
  const [fy, fm] = from.split("-");
  const [ty, tm] = to.split("-");
  if (fy !== ty) return `${formatDay(from)} – ${formatDay(to)}`;
  if (fm === tm) return `${short(from)} – ${Number(to.slice(8))}`;
  return `${short(from)} – ${short(to)}`;
}

/** "−$2.00", "+$1.00", or "$0.00" when it matches. */
export function signedCents(cents: number): string {
  if (cents === 0) return formatCents(0);
  return `${cents > 0 ? "+" : "−"}${formatCents(Math.abs(cents))}`;
}

/** Deposited less taken: negative when short. */
export const difference = (d: Pick<Deposit, "amountCents" | "expectedCents">) => d.amountCents - d.expectedCents;

// ── Refunds (ADR-114) ───────────────────────────────────────────────────────────────────────
export const REFUND_STATES = ["attention", "open", "done", "canceled"] as const;
export type RefundState = (typeof REFUND_STATES)[number];
export const REFUND_WAYS = ["online", "counter"] as const;
export type RefundWay = (typeof REFUND_WAYS)[number];

export const REFUND_STATE_LABEL: Record<RefundState, string> = {
  attention: "Needs attention",
  open: "On the way",
  done: "Refunded",
  canceled: "Canceled",
};
export const REFUND_WAY_LABEL: Record<RefundWay, string> = { online: "Online", counter: "At the counter" };

/** How the money went back. */
export const RETURN_LABEL: Record<string, string> = {
  card_online: "Card online",
  cash: "Cash",
  card_present: "Card machine",
  check: "Check",
  direct_pay: "Direct pay",
  ebt_snap: "EBT SNAP",
};
export const returnLabel = (method: string) => RETURN_LABEL[method] ?? method;

/** How it went back, in a sentence: "given back in cash", "given back to the EBT card". */
const BACK_WORDS: Record<string, string> = {
  cash: "in cash",
  card_present: "on the card machine",
  check: "by check",
  direct_pay: "by direct pay",
  ebt_snap: "to the EBT card",
  card_online: "to the card",
};
export const backWords = (method: string) => BACK_WORDS[method] ?? `as ${returnLabel(method).toLowerCase()}`;

/** Why it was given, when no reason was written. */
export const REFUND_KIND_WORDS: Record<string, string> = {
  staff: "Given by staff",
  late_payment: "Paid after the order closed",
  provider: "Made at Stripe",
  order_change: "Order changed",
};

const isOne = <T extends string>(all: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (all as readonly string[]).includes(value);

export interface Refund {
  readonly id: string;
  readonly orderId: string;
  readonly orderRef: string;
  readonly displayNumber: string;
  /** The order page is a part's page. */
  readonly groupId: string | null;
  readonly part: string | null;
  readonly way: RefundWay;
  /** How the money went back. */
  readonly method: string;
  readonly paidWith: string;
  readonly kind: string;
  readonly status: string;
  readonly state: RefundState;
  readonly amountCents: number;
  readonly reason: string | null;
  readonly failure: string | null;
  readonly attempts: number;
  readonly by: string | null;
  readonly createdAt: string;
  /** The location's day it was made. */
  readonly day: string;
  readonly settledAt: string | null;
  readonly replaces: string | null;
  readonly replacedBy: string | null;
}

export interface Refunds {
  readonly location: { readonly id: string; readonly name: string; readonly today: string };
  readonly overview: {
    readonly attention: number;
    readonly attentionCents: number;
    readonly open: number;
    readonly openCents: number;
    readonly onlineMonthCents: number;
    readonly counterMonthCents: number;
    readonly month: string;
  };
  readonly refunds: readonly Refund[];
  readonly total: number;
}

export const REFUNDS_PER_PAGE = 25;

export function toRefund(d: Raw): Refund {
  return {
    id: str(d.id),
    orderId: str(d.order_id),
    orderRef: str(d.order_ref),
    displayNumber: str(d.display_number),
    groupId: opt(d.group_id),
    part: opt(d.part),
    way: d.provider === "counter" ? "counter" : "online",
    method: str(d.method),
    paidWith: str(d.paid_with),
    kind: str(d.kind),
    status: str(d.status),
    state: isOne(REFUND_STATES, d.state) ? d.state : "canceled",
    amountCents: num(d.amount_cents),
    reason: opt(d.reason),
    failure: opt(d.failure),
    attempts: num(d.attempts),
    by: opt(d.by),
    createdAt: str(d.created_at),
    day: str(d.day),
    settledAt: opt(d.settled_at),
    replaces: opt(d.replaces),
    replacedBy: opt(d.replaced_by),
  };
}

export function toRefunds(raw: unknown): Refunds {
  const r = (raw ?? {}) as Raw;
  const location = (r.location ?? {}) as Raw;
  const o = (r.overview ?? {}) as Raw;
  return {
    location: { id: str(location.id), name: str(location.name), today: str(location.today) },
    overview: {
      attention: num(o.attention),
      attentionCents: num(o.attention_cents),
      open: num(o.open),
      openCents: num(o.open_cents),
      onlineMonthCents: num(o.online_month_cents),
      counterMonthCents: num(o.counter_month_cents),
      month: str(o.month),
    },
    refunds: list(r.refunds).map(toRefund),
    total: num(r.total),
  };
}

export interface RefundsQuery {
  readonly state: RefundState | null;
  readonly way: RefundWay | null;
  readonly page: number;
}

export function parseRefundsQuery(params: Params): RefundsQuery {
  const state = one(params, "state");
  const way = one(params, "way");
  const page = Number(one(params, "page"));
  return {
    state: isOne(REFUND_STATES, state) ? state : null,
    way: isOne(REFUND_WAYS, way) ? way : null,
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

export function refundsHref(query: RefundsQuery): string {
  const params = new URLSearchParams();
  if (query.state) params.set("state", query.state);
  if (query.way) params.set("way", query.way);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/refunds?${search}` : "/refunds";
}

/** The ways a counter payment may go back: the same way, or as cash (EBT SNAP only to the card). */
export function returnWays(paidWith: string): string[] {
  if (paidWith === "ebt_snap" || paidWith === "cash") return [paidWith];
  return [paidWith, "cash"];
}

/** The order as the admin knows it: "#5217". */
export const orderWords = (r: { displayNumber: string; orderRef: string }) =>
  r.displayNumber ? `#${r.displayNumber}` : r.orderRef;

// ── Transactions (ADR-116) ──────────────────────────────────────────────────────────────────
export const TX_TYPES = ["payment", "refund"] as const;
export type TxType = (typeof TX_TYPES)[number];
export const TX_TYPE_LABEL: Record<TxType, string> = { payment: "Payment", refund: "Refund" };
/** The ways money moves, in the till's order, card online last. */
export const TX_METHODS = ["cash", "card_present", "check", "direct_pay", "ebt_snap", "card_online"] as const;
export type TxMethod = (typeof TX_METHODS)[number];
export const DIVISION_WORD: Record<string, string> = { kitchen: "Kitchen", store: "Store" };

export interface Transaction {
  readonly id: string;
  readonly kind: TxType;
  readonly orderId: string;
  readonly orderRef: string;
  readonly displayNumber: string;
  readonly groupId: string | null;
  readonly divisions: readonly string[];
  readonly channel: string;
  readonly method: string;
  /** Signed: a refund is negative. */
  readonly amountCents: number;
  /** The location's own clock: "2026-12-24T14:05:00". */
  readonly at: string;
  readonly by: string | null;
  readonly reason: string | null;
  readonly reference: string | null;
}

export interface Transactions {
  readonly location: { readonly id: string; readonly name: string; readonly today: string };
  readonly from: string;
  readonly to: string;
  readonly summary: {
    readonly payments: number;
    readonly paymentsCents: number;
    readonly refunds: number;
    readonly refundsCents: number;
    readonly netCents: number;
  };
  readonly transactions: readonly Transaction[];
  readonly total: number;
  readonly truncated: boolean;
  readonly divisions: readonly { readonly code: string; readonly name: string }[];
  readonly staff: readonly { readonly id: string; readonly name: string }[];
}

export const TRANSACTIONS_PER_PAGE = 50;

export function toTransaction(t: Raw): Transaction {
  return {
    id: str(t.id),
    kind: t.kind === "refund" ? "refund" : "payment",
    orderId: str(t.order_id),
    orderRef: str(t.order_ref),
    displayNumber: str(t.display_number),
    groupId: opt(t.group_id),
    divisions: Array.isArray(t.divisions) ? (t.divisions as unknown[]).map(String) : [],
    channel: str(t.channel),
    method: str(t.method),
    amountCents: num(t.amount_cents),
    at: str(t.at),
    by: opt(t.by),
    reason: opt(t.reason),
    reference: opt(t.reference),
  };
}

export function toTransactions(raw: unknown): Transactions {
  const r = (raw ?? {}) as Raw;
  const location = (r.location ?? {}) as Raw;
  const s = (r.summary ?? {}) as Raw;
  return {
    location: { id: str(location.id), name: str(location.name), today: str(location.today) },
    from: str(r.from),
    to: str(r.to),
    summary: {
      payments: num(s.payments),
      paymentsCents: num(s.payments_cents),
      refunds: num(s.refunds),
      refundsCents: num(s.refunds_cents),
      netCents: num(s.net_cents),
    },
    transactions: list(r.transactions).map(toTransaction),
    total: num(r.total),
    truncated: r.truncated === true,
    divisions: list(r.divisions).map((d) => ({ code: str(d.code), name: str(d.name) })),
    staff: list(r.staff).map((s2) => ({ id: str(s2.id), name: str(s2.name) })),
  };
}

export interface TransactionsQuery {
  /** The range as chosen, for the select; the days themselves are from and to. */
  readonly range: RangeKey;
  /** Null: the database's default, today. */
  readonly from: string | null;
  readonly to: string | null;
  readonly type: TxType | null;
  readonly method: TxMethod | null;
  readonly division: string | null;
  readonly staff: string | null;
  /** The search: an order number, a reference, a person or a reason. */
  readonly q: string;
  readonly page: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseTransactionsQuery(params: Params): TransactionsQuery {
  const from = one(params, "from");
  const to = one(params, "to");
  const type = one(params, "type");
  const method = one(params, "method");
  const division = one(params, "division");
  const staff = one(params, "staff");
  const range = one(params, "range");
  const page = Number(one(params, "page"));
  const days = DAY.test(from) && DAY.test(to) && from <= to;
  return {
    range: days && RANGE_PRESETS.some((p) => p.key === range) ? (range as RangeKey) : days ? "custom" : "today",
    from: days ? from : null,
    to: days ? to : null,
    type: isOne(TX_TYPES, type) ? type : null,
    method: isOne(TX_METHODS, method) ? method : null,
    division: /^[a-z_]{1,40}$/.test(division) ? division : null,
    staff: ID.test(staff) ? staff : null,
    q: one(params, "q").trim().slice(0, 80),
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

export function transactionsHref(query: TransactionsQuery): string {
  const params = new URLSearchParams();
  if (query.from && query.to) {
    if (query.range !== "custom" && query.range !== "today") params.set("range", query.range);
    params.set("from", query.from);
    params.set("to", query.to);
  }
  if (query.type) params.set("type", query.type);
  if (query.method) params.set("method", query.method);
  if (query.division) params.set("division", query.division);
  if (query.staff) params.set("staff", query.staff);
  if (query.q) params.set("q", query.q);
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/transactions?${search}` : "/transactions";
}

const clockFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
/** The location's local time, as written: "2:05 PM" (read as UTC so no browser zone moves it). */
export function clockWords(at: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return "";
  return clockFormat.format(new Date(`${at.slice(0, 19)}Z`));
}

/** "Kitchen", "Store", "Kitchen and Store". */
export const divisionWords = (codes: readonly string[]) => codes.map((c) => DIVISION_WORD[c] ?? c).join(" and ");

/**
 * The CSV: one line a movement, the local day and time, amounts as signed numbers of dollars
 * (a number, so the formula guard leaves a refund's minus alone and spreadsheets add it up).
 */
export function transactionsCsvRows(rows: readonly Transaction[]): CsvCell[][] {
  return [
    ["Date", "Time", "Order", "Division", "Type", "Way", "By", "Amount", "Reason", "Reference"],
    ...rows.map((t) => [
      t.at.slice(0, 10),
      t.at.slice(11, 16),
      t.orderRef,
      divisionWords(t.divisions),
      TX_TYPE_LABEL[t.kind],
      returnLabel(t.method),
      t.by ?? (t.channel === "online" && t.kind === "payment" ? "Online" : ""),
      t.amountCents / 100,
      t.reason ?? "",
      t.reference ?? "",
    ]),
  ];
}

// ── Overview (ADR-117) ──────────────────────────────────────────────────────────────────────
export interface Takings {
  readonly payments: number;
  readonly paymentsCents: number;
  readonly refunds: number;
  readonly refundsCents: number;
  readonly netCents: number;
}

export interface FinanceOverview {
  readonly location: { readonly id: string; readonly name: string; readonly today: string };
  /** The month's first day. */
  readonly month: string;
  readonly today: Takings;
  readonly thisMonth: Takings;
  /** Fourteen days, ending today; the chart's shape. */
  readonly days: readonly { readonly date: string; readonly net_cents: number; readonly orders: number }[];
  readonly methods: readonly {
    readonly method: string;
    readonly takenCents: number;
    readonly backCents: number;
    readonly netCents: number;
  }[];
  readonly waiting: readonly PayoutMethod[];
  readonly attention: number;
  readonly attentionCents: number;
  readonly deposits: readonly Pick<
    Deposit,
    "id" | "method" | "coversFrom" | "coversTo" | "depositedOn" | "amountCents" | "expectedCents"
  >[];
}

const toTakings = (raw: unknown): Takings => {
  const t = (raw ?? {}) as Raw;
  return {
    payments: num(t.payments),
    paymentsCents: num(t.payments_cents),
    refunds: num(t.refunds),
    refundsCents: num(t.refunds_cents),
    netCents: num(t.net_cents),
  };
};

export function toFinanceOverview(raw: unknown): FinanceOverview {
  const r = (raw ?? {}) as Raw;
  const location = (r.location ?? {}) as Raw;
  const refunds = (r.refunds ?? {}) as Raw;
  const payouts = toPayouts({ methods: r.waiting, deposits: r.deposits });
  return {
    location: { id: str(location.id), name: str(location.name), today: str(location.today) },
    month: str(r.month),
    today: toTakings(r.today_summary),
    thisMonth: toTakings(r.month_summary),
    days: list(r.days).map((d) => ({ date: str(d.date), net_cents: num(d.net_cents), orders: num(d.payments) })),
    methods: list(r.methods).map((m) => ({
      method: str(m.method),
      takenCents: num(m.taken_cents),
      backCents: num(m.back_cents),
      netCents: num(m.net_cents),
    })),
    waiting: payouts.methods,
    attention: num(refunds.attention),
    attentionCents: num(refunds.attention_cents),
    deposits: payouts.deposits.map((d) => ({
      id: d.id,
      method: d.method,
      coversFrom: d.coversFrom,
      coversTo: d.coversTo,
      depositedOn: d.depositedOn,
      amountCents: d.amountCents,
      expectedCents: d.expectedCents,
    })),
  };
}

/** The month so far, as Transactions' address holds it. */
export const monthHref = (o: Pick<FinanceOverview, "month" | "location">, method: TxMethod | null = null) =>
  transactionsHref({
    range: "month",
    from: o.month,
    to: o.location.today,
    type: null,
    method,
    division: null,
    staff: null,
    q: "",
    page: 1,
  });
