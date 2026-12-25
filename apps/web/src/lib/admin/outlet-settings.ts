/**
 * Outlet settings (M3.1, ADR-066): the shape `api.outlet_settings` returns and the
 * pure helpers the Opening hours and Ordering pages share. The database checks
 * every value again; these only give the manager an early, plain answer.
 */

export interface TimeRange {
  readonly opens_at: string;
  readonly closes_at: string;
}

export interface SpecialDay {
  readonly date: string;
  readonly is_closed: boolean;
  readonly note: string | null;
  readonly hours: readonly TimeRange[];
}

export type PosMethod = "pickup" | "counter_handover";

export interface OutletSettings {
  readonly division_location_id: string;
  readonly timezone: string;
  /** The outlet's local date, YYYY-MM-DD. */
  readonly today: string;
  readonly can_edit: boolean;
  /** Pause and reopen online orders: Kitchen staff too (orders.pause_online, ADR-069). */
  readonly can_pause: boolean;
  readonly online_ordering_enabled: boolean;
  readonly pos_enabled: boolean;
  readonly allow_guest_checkout: boolean;
  readonly prep_minutes_min: number;
  readonly prep_minutes_max: number;
  readonly last_order_cutoff_minutes: number;
  readonly customer_cancel_window_minutes: number;
  readonly collection_deadline_minutes: number;
  readonly require_payment_before_handover: boolean;
  readonly allowed_pos_methods: readonly string[];
  readonly delivery_enabled: boolean;
  readonly delivery: DeliverySettings;
  /** Pay now at checkout (ADR-074); off until turned on here. */
  readonly card_payments_enabled: boolean;
  /** Minutes a customer has to pay before the order is cancelled (10–120). */
  readonly card_payment_minutes: number;
  /** EBT SNAP at the till (ADR-109): the Store's only, off until turned on here. */
  readonly ebt_snap: {
    readonly enabled: boolean;
    /** Groceries it may pay for, and tax-free groceries not marked yet. */
    readonly marked: number;
    readonly unmarked_groceries: number;
    readonly can_mark: boolean;
  } | null;
  /** New orders skip Pending (0049; moved here from Kitchen displays). */
  readonly auto_accept_online: boolean;
  readonly auto_accept_pos: boolean;
  /** Kitchen orders move along by themselves (ADR-103): Accepted, Preparing after 5 minutes, Ready 30 minutes before pickup. */
  readonly auto_progress: boolean;
  /** The location's "only registered tills can sell" (ADR-031, R-46); shared with the Store. */
  readonly location_id: string;
  readonly require_registered_pos_terminal: boolean;
  /** settings.edit at every outlet of the location (ADR-075). */
  readonly can_edit_location: boolean;
  readonly paused: boolean;
  /** Null while paused until reopened. */
  readonly paused_until: string | null;
  readonly open_now: boolean;
  readonly taking_orders_now: boolean;
  readonly hours: readonly (TimeRange & { readonly weekday: number })[];
  readonly special_days: readonly SpecialDay[];
}

/** Monday first, as the week reads on a rota; Sunday is weekday 0 in the database. */
export const WEEK: readonly { readonly weekday: number; readonly label: string }[] = [
  { weekday: 1, label: "Monday" },
  { weekday: 2, label: "Tuesday" },
  { weekday: 3, label: "Wednesday" },
  { weekday: 4, label: "Thursday" },
  { weekday: 5, label: "Friday" },
  { weekday: 6, label: "Saturday" },
  { weekday: 0, label: "Sunday" },
];

export interface DayHours {
  readonly weekday: number;
  readonly label: string;
  readonly ranges: readonly TimeRange[];
}

/** "24:00" (midnight) shows as 00:00 in a time field; the database stores a close of 00:00 as midnight. */
export const fieldTime = (t: string) => (t === "24:00" ? "00:00" : t);

/** The week as rows for the editor, Monday first; a day without hours is closed. */
export function weekRows(hours: OutletSettings["hours"]): DayHours[] {
  return WEEK.map((d) => ({
    ...d,
    ranges: hours
      .filter((h) => h.weekday === d.weekday)
      .map((h) => ({ opens_at: fieldTime(h.opens_at), closes_at: fieldTime(h.closes_at) })),
  }));
}

export function hoursPayload(rows: readonly DayHours[]) {
  return rows.flatMap((d) => d.ranges.map((r) => ({ weekday: d.weekday, ...r })));
}

const minutes = (t: string, closing: boolean) => {
  const [h, m] = t.split(":").map(Number);
  const value = h! * 60 + m!;
  return closing && value === 0 ? 1440 : value;
};

/** Why a day's opening times cannot be saved, or null. Mirrors private.hour_ranges. */
export function rangesProblem(ranges: readonly TimeRange[]): string | null {
  if (ranges.length > 3) return "Up to three opening times a day.";
  for (const r of ranges) {
    if (!/^\d{2}:\d{2}$/.test(r.opens_at) || !/^\d{2}:\d{2}$/.test(r.closes_at)) return "Give both times.";
    if (minutes(r.opens_at, false) >= minutes(r.closes_at, true))
      return "Closing must come after opening. Put hours past midnight on the next day.";
  }
  const sorted = [...ranges].sort((a, b) => minutes(a.opens_at, false) - minutes(b.opens_at, false));
  for (let i = 1; i < sorted.length; i++) {
    if (minutes(sorted[i]!.opens_at, false) < minutes(sorted[i - 1]!.closes_at, true))
      return "Opening times on one day cannot overlap.";
  }
  return null;
}

/** "13:30" → "1:30 PM"; "00:00" and "24:00" as a close → "midnight". */
export function clockLabel(t: string, closing = false): string {
  const value = minutes(t, closing);
  if (value === 1440 || (value === 0 && closing)) return "midnight";
  const h = Math.floor(value / 60);
  const m = value % 60;
  const suffix = h < 12 ? "AM" : "PM";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function rangesLabel(ranges: readonly TimeRange[]): string {
  if (ranges.length === 0) return "Closed";
  return ranges.map((r) => `${clockLabel(r.opens_at)} – ${clockLabel(r.closes_at, true)}`).join(", ");
}

/** "2026-12-24" → "Thu, Dec 24" (a calendar date, not a moment: no time zone shift). */
export function dateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y!, m! - 1, d!)),
  );
}

export interface OrderingInput {
  readonly onlineOrderingEnabled: boolean;
  readonly posEnabled: boolean;
  readonly allowGuestCheckout: boolean;
  readonly prepMinutesMin: number;
  readonly prepMinutesMax: number;
  readonly lastOrderCutoffMinutes: number;
  readonly customerCancelWindowMinutes: number;
  readonly collectionDeadlineMinutes: number;
  readonly requirePaymentBeforeHandover: boolean;
  readonly allowedPosMethods: readonly PosMethod[];
}

const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** Why the ordering settings cannot be saved, or null. Mirrors api.save_outlet_ordering. */
export function orderingProblem(s: OrderingInput): string | null {
  if (!whole(s.prepMinutesMin, 0, 1440) || !whole(s.prepMinutesMax, 1, 1440) || s.prepMinutesMin > s.prepMinutesMax)
    return "The prep estimate runs from 0 to 1440 minutes, shortest first.";
  if (!whole(s.lastOrderCutoffMinutes, 0, 240)) return "Last orders are 0 to 240 minutes before closing.";
  if (!whole(s.customerCancelWindowMinutes, 0, 120)) return "Customers can cancel for 0 to 120 minutes.";
  if (!whole(s.collectionDeadlineMinutes, 15, 1440)) return "A ready order waits 15 to 1440 minutes.";
  if (s.allowedPosMethods.length === 0) return "Choose how the till hands orders over.";
  return null;
}

/** The box a problem on the Ordering page is about, by its name, so the cursor can go there. */
export function problemBox(problem: string): string | null {
  const boxes: readonly (readonly [RegExp, string])[] = [
    [/prep estimate/, "prepMinutesMin"],
    [/^Last orders/, "lastOrderCutoffMinutes"],
    [/^Customers can cancel/, "customerCancelWindowMinutes"],
    [/^A ready order/, "collectionDeadlineMinutes"],
    [/map point|deliveries start/, "point"],
    [/distance/, "miles"],
    [/^Each fee/, "fee"],
    [/minimum order/, "minimum"],
    [/free delivery/, "freeFrom"],
    [/^Time to pay/, "cardMinutes"],
  ];
  return boxes.find(([words]) => words.test(problem))?.[1] ?? null;
}

export function orderingInput(s: OutletSettings): OrderingInput {
  return {
    onlineOrderingEnabled: s.online_ordering_enabled,
    posEnabled: s.pos_enabled,
    allowGuestCheckout: s.allow_guest_checkout,
    prepMinutesMin: s.prep_minutes_min,
    prepMinutesMax: s.prep_minutes_max,
    lastOrderCutoffMinutes: s.last_order_cutoff_minutes,
    customerCancelWindowMinutes: s.customer_cancel_window_minutes,
    collectionDeadlineMinutes: s.collection_deadline_minutes,
    requirePaymentBeforeHandover: s.require_payment_before_handover,
    allowedPosMethods: s.allowed_pos_methods
      .filter((m): m is PosMethod => m === "pickup" || m === "counter_handover")
      .sort(),
  };
}

/** Delivery fees by straight-line distance (ADR-070), as api.outlet_settings returns them. */
export interface DeliverySettings {
  readonly origin_latitude: number | null;
  readonly origin_longitude: number | null;
  readonly minimum_cents: number;
  readonly free_from_cents: number | null;
  readonly tiers: readonly { readonly up_to_miles: number; readonly fee_cents: number }[];
}

/** The Delivery card's fields, as typed: dollars and miles as text. */
export interface DeliveryForm {
  /** "29.65, -95.55": pasted from a map. Empty = not set. */
  readonly point: string;
  readonly tiers: readonly { readonly miles: string; readonly fee: string }[];
  readonly minimum: string;
  /** Empty = never free. */
  readonly freeFrom: string;
}

export interface DeliveryPayload {
  readonly origin_latitude: number | null;
  readonly origin_longitude: number | null;
  readonly tiers: { up_to_miles: number; fee_cents: number }[];
  readonly minimum_cents: number;
  readonly free_from_cents: number | null;
}

const dollars = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

export function deliveryForm(d: DeliverySettings): DeliveryForm {
  return {
    point: d.origin_latitude === null ? "" : `${Number(d.origin_latitude)}, ${Number(d.origin_longitude)}`,
    tiers: d.tiers.map((t) => ({ miles: String(Number(t.up_to_miles)), fee: dollars(Number(t.fee_cents)) })),
    minimum: dollars(Number(d.minimum_cents)),
    freeFrom: d.free_from_cents === null ? "" : dollars(Number(d.free_from_cents)),
  };
}

/** "12.5" → 1250 cents; null when it is not an amount of dollars and cents. */
function cents(text: string): number | null {
  const t = text.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** The payload for api.save_delivery_settings, or why it cannot be saved. Mirrors the database's checks. */
export function deliveryPayload(f: DeliveryForm): { payload: DeliveryPayload } | { problem: string } {
  let lat: number | null = null;
  let lng: number | null = null;
  if (f.point.trim()) {
    const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(f.point);
    if (!m) return { problem: "Give the map point as latitude, longitude (for example 29.6500, -95.5500)." };
    lat = Math.round(Number(m[1]) * 1e6) / 1e6;
    lng = Math.round(Number(m[2]) * 1e6) / 1e6;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { problem: "That map point is not on Earth." };
  }
  const tiers: { up_to_miles: number; fee_cents: number }[] = [];
  for (const t of f.tiers) {
    const miles = Number(t.miles);
    const fee = cents(t.fee);
    if (!/^\d+(\.\d{1,2})?$/.test(t.miles.trim()) || miles <= 0 || miles > 50)
      return { problem: "Each distance is up to 50 miles." };
    if (fee === null || fee > 100000) return { problem: "Each fee is 0 to 1000 dollars." };
    tiers.push({ up_to_miles: miles, fee_cents: fee });
  }
  if (tiers.length > 10) return { problem: "Up to ten distances." };
  if (new Set(tiers.map((t) => t.up_to_miles)).size !== tiers.length)
    return { problem: "Two distances cannot be the same." };
  if (tiers.length && lat === null) return { problem: "Set where deliveries start before adding distances." };
  const minimum = cents(f.minimum || "0");
  if (minimum === null || minimum > 10_000_000) return { problem: "Give the minimum order in dollars." };
  const freeFrom = f.freeFrom.trim() ? cents(f.freeFrom) : null;
  if (f.freeFrom.trim() && (freeFrom === null || freeFrom > 10_000_000))
    return { problem: "Give the free delivery amount in dollars, or leave it empty." };
  tiers.sort((a, b) => a.up_to_miles - b.up_to_miles);
  return {
    payload: { origin_latitude: lat, origin_longitude: lng, tiers, minimum_cents: minimum, free_from_cents: freeFrom },
  };
}
