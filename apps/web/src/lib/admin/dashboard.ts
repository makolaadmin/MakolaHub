import type { DivisionCode } from "@makola/config";
import type { OrderRow } from "./orders";
import { clockLabel, type OutletSettings, type TimeRange } from "./outlet-settings";
import { addDays, type ReportItem } from "./reports";
import { stockState, type StockItem } from "./stock";

/**
 * The Admin Dashboard (ADR-125): the business today, at a glance, for everyone who opens
 * Admin, each part only for those who may see it. Every figure comes from the page it links
 * to (Reports, Orders, Stock, Devices, Maintenance, Refunds), so the two always agree. These
 * helpers are pure, so the rules are unit-tested; the server file only gathers.
 */

/* ── Time ────────────────────────────────────────────────────────────────── */

/** The wall clock in a time zone: its date, weekday (Sunday 0, as the database counts) and minute of the day. */
export function wallClock(now: Date, timeZone: string): { date: string; weekday: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(part("weekday"));
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday,
    minute: (Number(part("hour")) % 24) * 60 + Number(part("minute")),
  };
}

/** "Good morning" until noon, "Good afternoon" until five, then "Good evening". */
export function greeting(minute: number): string {
  if (minute < 12 * 60) return "Good morning";
  if (minute < 17 * 60) return "Good afternoon";
  return "Good evening";
}

/** The first word of a name, for the greeting: "Ama Mensah" → "Ama". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

const LONG_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
/** "Thursday, December 24". */
export const longDay = (date: string) => LONG_DAY.format(new Date(`${date}T00:00:00Z`));

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
/** "Thursday". */
export const weekdayName = (date: string) => WEEKDAY.format(new Date(`${date}T00:00:00Z`));

/* ── Sales against the same day last week ────────────────────────────────── */

/**
 * The same day a week ago, up to this moment: the hours of that day that had begun by
 * `now` less seven days. An hour still running counts in full, as today's does.
 */
export function soFarLastWeek(hours: readonly { starts_at: string; net_cents: number }[], now: Date): number {
  return soFarBefore(hours, now, 7);
}

/** A day `days` back, up to this moment: the hours of it that had begun by `now` less those days. */
export function soFarBefore(
  hours: readonly { starts_at: string; net_cents: number }[],
  now: Date,
  days: number,
): number {
  const then = now.getTime() - days * 86_400_000;
  return hours.filter((h) => Date.parse(h.starts_at) <= then).reduce((sum, h) => sum + h.net_cents, 0);
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
/** Whole days from one date to another. */
export const daysBetween = (from: string, to: string) => Math.round(dayNumber(to) - dayNumber(from));

/** The Monday of a date's week, as a rota reads it. */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export interface Period {
  readonly from: string;
  readonly to: string;
  /**
   * The same days last time, to set it against: the whole days before today's match
   * (`fullTo` before `from` means none), and the day that matches today, counted up to
   * this moment (null when last month had no such day).
   */
  readonly before: { readonly from: string; readonly fullTo: string; readonly partial: string | null };
}

/** This week (Monday to today) or this month (the 1st to today), and the same days last time. */
export function periodOf(kind: "week" | "month", today: string): Period {
  if (kind === "week") {
    const from = weekStart(today);
    return {
      from,
      to: today,
      before: { from: addDays(from, -7), fullTo: addDays(today, -8), partial: addDays(today, -7) },
    };
  }
  const from = `${today.slice(0, 7)}-01`;
  const lastFirst = `${addDays(from, -1).slice(0, 7)}-01`;
  const lastDays = daysBetween(lastFirst, from);
  const day = Number(today.slice(8, 10));
  if (day > lastDays) {
    // The 31st after a 30-day month: last month is there whole.
    return { from, to: today, before: { from: lastFirst, fullTo: addDays(from, -1), partial: null } };
  }
  return {
    from,
    to: today,
    before: { from: lastFirst, fullTo: addDays(lastFirst, day - 2), partial: addDays(lastFirst, day - 1) },
  };
}

export interface Change {
  readonly direction: "up" | "down" | "same";
  /** Whole percent, or null when there is nothing to compare with. */
  readonly percent: number | null;
}

/** How today stands against the same time last week. */
export function changeOf(now: number, before: number): Change {
  if (before <= 0) return { direction: now > 0 ? "up" : "same", percent: null };
  const percent = Math.round(((now - before) / before) * 100);
  return { direction: percent > 0 ? "up" : percent < 0 ? "down" : "same", percent: Math.abs(percent) };
}

/* ── The outlets: open, closed, paused ───────────────────────────────────── */

export type OutletState = "open" | "paused" | "till" | "closed";

export interface OutletLine {
  readonly division: DivisionCode;
  readonly state: OutletState;
  /** "Open until 9:00 PM", "Opens at 11:00 AM", "Opens Friday 11:00 AM", "Closed". */
  readonly words: string;
  /** "Online orders paused", "Till only", or nothing. */
  readonly detail: string | null;
}

const toMinutes = (t: string, closing: boolean) => {
  const [h, m] = t.split(":").map(Number);
  const value = h! * 60 + m!;
  return closing && value === 0 ? 1440 : value;
};

/** A day's opening times: its special day when it has one, otherwise the week's. */
function rangesOn(settings: Pick<OutletSettings, "hours" | "special_days">, date: string, weekday: number) {
  const special = settings.special_days.find((d) => d.date === date);
  if (special) return special.is_closed ? [] : special.hours;
  return settings.hours.filter((h) => h.weekday === weekday);
}

const sorted = (ranges: readonly TimeRange[]) =>
  [...ranges].sort((a, b) => toMinutes(a.opens_at, false) - toMinutes(b.opens_at, false));

/**
 * Where an outlet stands now, in a few words. Open and closed follow the database's own
 * `open_now`; the times come from the opening hours (a special day first), so "until" and
 * "opens" name the shop's clock.
 */
export function outletLine(
  division: DivisionCode,
  settings: Pick<
    OutletSettings,
    "open_now" | "paused" | "paused_until" | "online_ordering_enabled" | "hours" | "special_days" | "timezone"
  >,
  now: Date,
): OutletLine {
  const clock = wallClock(now, settings.timezone);
  const today = sorted(rangesOn(settings, clock.date, clock.weekday));
  if (settings.open_now) {
    const current = today.find(
      (r) => toMinutes(r.opens_at, false) <= clock.minute && clock.minute < toMinutes(r.closes_at, true),
    );
    const words = current ? `Open until ${clockLabel(current.closes_at, true)}` : "Open";
    if (settings.paused) {
      const until = settings.paused_until
        ? ` until ${new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: settings.timezone }).format(new Date(settings.paused_until))}`
        : "";
      return { division, state: "paused", words, detail: `Online orders paused${until}` };
    }
    if (!settings.online_ordering_enabled) return { division, state: "till", words, detail: "Till only" };
    return { division, state: "open", words, detail: null };
  }
  const later = today.find((r) => toMinutes(r.opens_at, false) > clock.minute);
  if (later) return { division, state: "closed", words: `Opens at ${clockLabel(later.opens_at)}`, detail: null };
  for (let n = 1; n <= 7; n++) {
    const date = addDays(clock.date, n);
    const first = sorted(rangesOn(settings, date, (clock.weekday + n) % 7))[0];
    if (first) {
      const day = n === 1 ? "tomorrow" : weekdayName(date);
      return { division, state: "closed", words: `Opens ${day} ${clockLabel(first.opens_at)}`, detail: null };
    }
  }
  return { division, state: "closed", words: "Closed", detail: null };
}

/* ── Orders ──────────────────────────────────────────────────────────────── */

const OPEN = new Set(["held", "pending", "accepted", "preparing", "ready", "out_for_delivery"]);

/**
 * When a part is due: its pickup time, or for an order wanted as soon as possible, from
 * when the kitchen took it (accepted, else placed) plus its prep estimate.
 */
export function dueAt(row: Pick<OrderRow, "scheduled_for" | "accepted_at" | "placed_at" | "prep_estimate_minutes">) {
  if (row.scheduled_for) return Date.parse(row.scheduled_for);
  const from = Date.parse(row.accepted_at ?? row.placed_at);
  return from + (row.prep_estimate_minutes ?? 0) * 60_000;
}

export interface OrderFigures {
  /** Orders placed today, a mixed order once, cancelled ones left out. */
  readonly today: number;
  readonly online: number;
  readonly counter: number;
  /** Parts waiting to be accepted. */
  readonly fresh: number;
  /** Parts accepted or being prepared. */
  readonly inProgress: number;
  /** Parts ready and waiting to be collected, as the Ready tab counts them (those nobody marked collected too). */
  readonly ready: number;
  /** Ready parts nobody marked collected an hour after pickup (ADR-103). */
  readonly unknown: number;
  /** Parts past their time and not ready yet. */
  readonly late: number;
}

/**
 * The order figures as api.division_order_counts gives them (ADR-132): counted in the database
 * with no row limit, by the rules the Orders page uses. Anything missing reads as 0.
 */
export function toOrderFigures(value: unknown): OrderFigures {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const n = (key: string) => {
    const x = v[key];
    return typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.trunc(x) : 0;
  };
  return {
    today: n("today"),
    online: n("online"),
    counter: n("counter"),
    fresh: n("fresh"),
    inProgress: n("in_progress"),
    ready: n("ready"),
    unknown: n("unknown"),
    late: n("late"),
  };
}

/** The open parts next due, soonest first; parts nobody marked collected wait in Needs attention instead. */
export function comingUp(rows: readonly OrderRow[], limit = 5): OrderRow[] {
  return rows
    .filter((r) => OPEN.has(r.status) && !r.unknown_at)
    .sort((a, b) => dueAt(a) - dueAt(b) || a.label.localeCompare(b.label))
    .slice(0, limit);
}

/* ── Best sellers ────────────────────────────────────────────────────────── */

export interface BestSeller {
  readonly key: string;
  readonly division: DivisionCode;
  readonly name: string;
  readonly quantity: number;
  readonly net_cents: number;
}

/** The products sold most, by quantity, their sizes added together. */
export function bestSellers(items: readonly ReportItem[], limit = 5): BestSeller[] {
  const byProduct = new Map<string, BestSeller>();
  for (const item of items) {
    const key = `${item.division}:${item.product_id}`;
    const seen = byProduct.get(key);
    byProduct.set(key, {
      key,
      division: item.division,
      name: item.name,
      quantity: (seen?.quantity ?? 0) + item.quantity,
      net_cents: (seen?.net_cents ?? 0) + item.net_cents,
    });
  }
  return [...byProduct.values()]
    .sort((a, b) => b.quantity - a.quantity || b.net_cents - a.net_cents || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/* ── Needs attention ─────────────────────────────────────────────────────── */

export type AttentionTone = "danger" | "warn" | "info";

export interface AttentionItem {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly tone: AttentionTone;
  readonly href: string;
  /** A few muted words: "$42.00", "since Dec 20". */
  readonly note?: string;
}

/** Sold out (or at none left, or below zero) and running low, as Stock names them. */
export function stockCounts(items: readonly Pick<StockItem, "onHand" | "lowStockAt" | "mode">[]) {
  let out = 0;
  let low = 0;
  for (const item of items) {
    const state = stockState(item);
    if (state === "low") low++;
    else if (state !== "in_stock") out++;
  }
  return { out, low };
}

export interface AttentionInput {
  readonly orders: OrderFigures | null;
  /** Stuck refunds and open chargebacks (ADR-074), and whether the payments job stopped. */
  readonly payments: { readonly items: number; readonly stalled: boolean } | null;
  readonly stock: { readonly out: number; readonly low: number } | null;
  readonly devices: { readonly offline: number } | null;
  readonly maintenance: { readonly late: number; readonly due: number; readonly repair: number } | null;
  readonly refunds: { readonly count: number; readonly note?: string } | null;
  /** Deliveries recorded with no invoice (ADR-134). */
  readonly invoices?: { readonly missing: number } | null;
  /** Counts from the stock tablet that wait for a manager (ADR-156). */
  readonly counts?: { readonly waiting: number } | null;
  /** What the shop server's sync asks a manager to look at, refused rows included (ADR-157). */
  readonly shopServer?: { readonly flags: number } | null;
}

/**
 * The things that need someone, most pressing first. Only those with something in them are
 * listed, each opening the page that deals with it; an empty list means all is well.
 */
export function attentionItems(input: AttentionInput): AttentionItem[] {
  const all: AttentionItem[] = [];
  const add = (item: AttentionItem) => {
    if (item.count > 0) all.push(item);
  };
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const { orders, payments, stock, devices, maintenance, refunds, invoices, counts, shopServer } = input;
  if (orders) {
    add({
      key: "new",
      label: plural(orders.fresh, "New order to accept", "New orders to accept"),
      count: orders.fresh,
      tone: "danger",
      href: "/orders?tab=new",
    });
    add({
      key: "late",
      label: plural(orders.late, "Order past its time", "Orders past their time"),
      count: orders.late,
      tone: "danger",
      href: "/orders?tab=active",
    });
    add({
      key: "unknown",
      label: "Not marked collected",
      count: orders.unknown,
      tone: "warn",
      href: "/orders?tab=unknown",
    });
  }
  if (payments) {
    add({
      key: "payments",
      label: plural(payments.items, "Payment to look at", "Payments to look at"),
      count: payments.items,
      tone: "danger",
      href: "/orders",
    });
    if (payments.stalled) {
      all.push({ key: "job", label: "Card payments job stopped", count: 1, tone: "danger", href: "/orders" });
    }
  }
  if (refunds) {
    add({
      key: "refunds",
      label: plural(refunds.count, "Refund to see to", "Refunds to see to"),
      count: refunds.count,
      tone: "danger",
      href: "/refunds?state=attention",
      note: refunds.note,
    });
  }
  if (stock) {
    add({ key: "out", label: "Sold out", count: stock.out, tone: "warn", href: "/stock" });
    add({ key: "low", label: "Running low", count: stock.low, tone: "warn", href: "/stock" });
  }
  if (counts) {
    add({
      key: "counts",
      label: plural(counts.waiting, "Stock count to check", "Stock counts to check"),
      count: counts.waiting,
      tone: "warn",
      href: "/stock?count=all",
    });
  }
  if (invoices) {
    add({
      key: "invoices",
      label: "Invoice missing",
      count: invoices.missing,
      tone: "warn",
      href: "/pay-run?tab=missing",
    });
  }
  if (devices) {
    add({
      key: "devices",
      label: plural(devices.offline, "Device offline", "Devices offline"),
      count: devices.offline,
      tone: "warn",
      href: "/devices",
    });
  }
  if (shopServer) {
    add({
      key: "shop-server",
      label: "Shop server to check",
      count: shopServer.flags,
      tone: "warn",
      href: "/devices",
    });
  }
  if (maintenance) {
    add({ key: "service-late", label: "Service overdue", count: maintenance.late, tone: "warn", href: "/maintenance" });
    add({
      key: "service-due",
      label: "Service due soon",
      count: Math.max(0, maintenance.due - maintenance.late),
      tone: "info",
      href: "/maintenance",
    });
    add({
      key: "repair",
      label: "In repair",
      count: maintenance.repair,
      tone: "info",
      href: "/maintenance?show=repair",
    });
  }
  const rank: Record<AttentionTone, number> = { danger: 0, warn: 1, info: 2 };
  return all.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
