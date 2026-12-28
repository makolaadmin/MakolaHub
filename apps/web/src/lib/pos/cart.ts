import { countedSize } from "../catalogue/pieces";
import { nowCents } from "../catalogue/pricing";
import type { DivisionCode, PosCustomer, PosItem, PosMethod, PosOutlet, PosVariant } from "./types";

/**
 * The register's cart (UI_UX §3.4, §3.7). It lives in the till's memory only:
 * no prices leave the browser. Line prices shown here are an estimate from the
 * catalogue; every total the cashier sees or charges comes from api.quote_cart,
 * and api.place_order prices the order again (ADR-005).
 */

export interface PosCartLine {
  /** Identical choices share a key and merge. */
  readonly key: string;
  readonly offeringId: string;
  readonly divisionId: string;
  readonly divisionCode: DivisionCode;
  readonly variantId: string;
  readonly name: string;
  readonly variantName: string | null;
  /** Set for a size counted in pieces (ADR-146): its name, and the pieces in one. */
  readonly counted?: { readonly size: string; readonly pieces: number } | null;
  readonly modifierIds: readonly string[];
  readonly modifierNames: readonly string[];
  readonly note: string | null;
  /** A count, or the weight of something sold by weight. */
  readonly quantity: number;
  /** What the weight is in ("lb"); null for things sold each. */
  readonly unit: string | null;
  /** Catalogue price of one (or one lb) with its options, after its offer, for display only. */
  readonly unitCents: number;
}

/** A variant's price after its best offer (ADR-079), for display; the database prices the order. */
export function variantNowCents(v: PosVariant): number {
  return nowCents({
    priceCents: v.price_cents,
    compareAtCents: v.compare_at_cents,
    offerCents: v.offer_unit_discount_cents ?? 0,
  });
}

export const MAX_LINE_QUANTITY = 99;

/** What a variant's quantity is measured in, or null when it is counted (ADR-035). */
export function weighedIn(v: PosVariant): string | null {
  return v.sold_by === "unit" ? null : v.unit;
}

/** A weight as typed at the till: up to two decimals, the step of the scale. Null when it is not one. */
export function parseWeight(raw: string): number | null {
  const text = raw.trim();
  if (!/^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const weight = Number(text);
  return weight > 0 ? weight : null;
}

/** "1.35 lb" */
export function formatWeight(quantity: number, unit: string): string {
  return `${quantity.toFixed(2)} ${unit}`;
}

/** The line's price for display, rounded to the cent once, like the order (ADR-035). */
export function lineCents(line: Pick<PosCartLine, "unitCents" | "quantity">): number {
  return Math.round((line.unitCents * Math.round(line.quantity * 1000)) / 1000);
}

export function lineKey(offeringId: string, variantId: string, modifierIds: readonly string[], note: string | null) {
  return [offeringId, variantId, [...modifierIds].sort().join("+"), (note ?? "").trim()].join("|");
}

export interface LineChoice {
  readonly item: PosItem;
  readonly variantId: string;
  readonly modifierIds: readonly string[];
  readonly note: string | null;
  readonly quantity: number;
}

/** A cart line for a choice, priced from the catalogue for display. */
export function lineFor({ item, variantId, modifierIds, note, quantity }: LineChoice): PosCartLine {
  const variant = item.variants.find((v) => v.variant_id === variantId) ?? item.variants[0]!;
  const options = item.modifier_groups.flatMap((g) => g.options).filter((o) => modifierIds.includes(o.id));
  const unit = weighedIn(variant);
  const trimmed = note?.trim() ? note.trim().slice(0, 240) : null;
  return {
    key: lineKey(item.offering_id, variant.variant_id, modifierIds, trimmed),
    offeringId: item.offering_id,
    divisionId: item.division_id,
    divisionCode: item.division_code,
    variantId: variant.variant_id,
    name: item.name,
    variantName: item.variants.length > 1 ? variant.name : null,
    counted: variant.pieces && !unit ? { size: variant.name, pieces: variant.pieces } : null,
    modifierIds: [...modifierIds],
    modifierNames: options.map((o) => o.name),
    note: trimmed,
    quantity: unit ? quantity : clampQuantity(quantity),
    unit,
    unitCents: variantNowCents(variant) + options.reduce((sum, o) => sum + o.price_delta_cents, 0),
  };
}

/** The size under a line's name: its name, or "2 Plates = 4 pcs" when it is counted in pieces. */
export function lineSize(line: Pick<PosCartLine, "quantity" | "variantName" | "counted">): string | null {
  return countedSize(line.quantity, line.counted?.size ?? null, line.counted?.pieces) ?? line.variantName;
}

export function clampQuantity(quantity: number): number {
  return Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.round(quantity)));
}

/** Each weighed piece keeps its own line, so its key is made unique. */
function ownKey(lines: readonly PosCartLine[], key: string): string {
  let free = key;
  for (let n = 2; lines.some((l) => l.key === free); n += 1) free = `${key}#${n}`;
  return free;
}

/** Adds a line, merging it into an identical one. Weighed pieces never merge: two are two weighings. */
export function addLine(lines: readonly PosCartLine[], line: PosCartLine): PosCartLine[] {
  if (line.unit) return [...lines, { ...line, key: ownKey(lines, line.key) }];
  const existing = lines.find((l) => l.key === line.key);
  if (!existing) return [...lines, line];
  return lines.map((l) => (l.key === line.key ? { ...l, quantity: clampQuantity(l.quantity + line.quantity) } : l));
}

/** Replaces the line `key` (an edit from the options dialog), merging if the new choices match another line. */
export function replaceLine(lines: readonly PosCartLine[], key: string, line: PosCartLine): PosCartLine[] {
  const without = lines.filter((l) => l.key !== key);
  const index = lines.findIndex((l) => l.key === key);
  if (!line.unit && without.some((l) => l.key === line.key)) return addLine(without, line);
  const next = [...without];
  const placed = line.unit ? { ...line, key: ownKey(without, line.key) } : line;
  next.splice(index < 0 ? next.length : index, 0, placed);
  return next;
}

export function setQuantity(lines: readonly PosCartLine[], key: string, quantity: number): PosCartLine[] {
  if (quantity <= 0) return lines.filter((l) => l.key !== key);
  return lines.map((l) => (l.key === key ? { ...l, quantity: l.unit ? quantity : clampQuantity(quantity) } : l));
}

/** How many things are in the cart: a weighed piece is one, whatever it weighs. */
export function itemCount(lines: readonly PosCartLine[]): number {
  return lines.reduce((sum, l) => sum + (l.unit ? 1 : l.quantity), 0);
}

/** The cart's divisions in a stable order (Kitchen first). */
export function cartDivisions(lines: readonly PosCartLine[]): DivisionCode[] {
  const present = new Set(lines.map((l) => l.divisionCode));
  return (["kitchen", "store"] as const).filter((d) => present.has(d));
}

export type OrderType = "pos" | "phone";

/**
 * The fulfillment method for a division (FR-P-08): Store items are handed over
 * at the counter on a walk-in sale; anything else is a pickup. A phone order is
 * collected later, Store items too (ADR-094), unless the outlet only hands over.
 */
export function methodFor(outlet: PosOutlet, orderType: OrderType): PosMethod | null {
  if (orderType === "pos" && outlet.methods.includes("counter_handover")) return "counter_handover";
  if (outlet.methods.includes("pickup")) return "pickup";
  return null;
}

/**
 * Groceries taken along at the counter are sold at any hour (ADR-158). What the Kitchen makes, or
 * someone comes back for, has a last-order time. The database has the same rule.
 */
export function hasLastOrderTime(outlet: PosOutlet, method: PosMethod | null): boolean {
  return method !== "counter_handover" || outlet.division_code === "kitchen";
}

/** The pickup times every one of these outlets offers; null when there is nothing to collect later. */
export function sharedSlots(outlets: readonly PosOutlet[]): readonly string[] | null {
  const [first, ...others] = outlets.map((o) => o.slots);
  if (!first) return null;
  if (!others.length) return first;
  const sets = others.map((slots) => new Set(slots));
  return first.filter((slot) => sets.every((set) => set.has(slot)));
}

export interface CustomerChoice {
  /** An existing customer, found by phone or name. */
  readonly id?: string;
  /** A new customer: created by the order (needs customers.create). With `id`, the name for this order only. */
  readonly name?: string;
  readonly phone?: string;
  readonly email?: string;
}

/** Who the order is for, when they collect it and how it came in: typed before or while adding items. */
export interface OrderDetails {
  readonly orderType: OrderType;
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  /** The saved customer the name and phone belong to. */
  readonly saved: PosCustomer | null;
  /** An ISO pickup time, or null for as soon as possible. */
  readonly slot: string | null;
  /** ASAP was chosen in the pickup window. An order with no choice also goes out as soon as possible. */
  readonly asap: boolean;
  /** For the kitchen and the ticket: typed above the totals. */
  readonly note: string;
  /** One extra per order (ADR-079): a promo code the customer gave, or their points. */
  readonly code: string | null;
  readonly useReward: boolean;
}

export const NO_DETAILS: OrderDetails = {
  orderType: "pos",
  name: "",
  phone: "",
  email: "",
  saved: null,
  slot: null,
  asap: false,
  note: "",
  code: null,
  useReward: false,
};

/** The customer the order is placed for; null for a walk-in who gave nothing. */
export function customerOf(details: OrderDetails): CustomerChoice | null {
  const name = details.name.trim();
  // The record they belong to, with the name given today when it differs.
  if (details.saved) {
    return { id: details.saved.id, name: name && name !== details.saved.name ? name : undefined };
  }
  const email = details.email.trim();
  if (!name && !details.phone.trim() && !email) return null;
  return { name: name || undefined, phone: toE164(details.phone) ?? undefined, email: email || undefined };
}

export interface CheckoutInput {
  readonly locationId: string;
  readonly orderType: OrderType;
  readonly customer: CustomerChoice | null;
  /** Per division id: an ISO pickup time, or null for as soon as possible. */
  readonly pickupAt: Readonly<Record<string, string | null>>;
  readonly note: string | null;
  readonly confirmAfterCutoff: boolean;
  /**
   * Manager approvals for a cutoff override (ADR-062): per outlet id, the approval id,
   * bound to the order's idempotency key `key`.
   */
  readonly cutoffApprovals?: { readonly key: string; readonly byOutlet: Readonly<Record<string, string>> } | null;
  /** One extra per order (ADR-079): a promo code the customer gave, or their points (a found customer). */
  readonly couponCode?: string | null;
  readonly useReward?: boolean;
  /** What EBT SNAP pays of it: the groceries it covers have no tax (ADR-109). */
  readonly snapCents?: number;
  /**
   * An add-on (ADR-034, ADR-080): the open order these items join. The database checks it
   * is open at this location and gives the add-on that order's customer.
   */
  readonly relatedOrderId?: string | null;
}

/** The order-core payload of the cart (no prices, ever). */
export function orderPayload(
  lines: readonly PosCartLine[],
  outlets: readonly PosOutlet[],
  input: CheckoutInput,
): Record<string, unknown> {
  const divisionIds = [...new Set(lines.map((l) => l.divisionId))];
  const groups = divisionIds.map((divisionId) => {
    const outlet = outlets.find((o) => o.division_id === divisionId);
    const method = outlet ? methodFor(outlet, input.orderType) : null;
    const scheduled = method === "pickup" ? (input.pickupAt[divisionId] ?? null) : null;
    return { division_id: divisionId, method: method ?? "pickup", ...(scheduled ? { scheduled_for: scheduled } : {}) };
  });
  const customer = input.customer;
  return {
    channel: input.orderType,
    origin_app: "pos",
    location_id: input.locationId,
    ...(customer
      ? {
          customer: customer.id
            ? { id: customer.id, ...(customer.name?.trim() ? { name: customer.name.trim() } : {}) }
            : {
                ...(customer.name?.trim() ? { name: customer.name.trim() } : {}),
                ...(customer.phone ? { phone: customer.phone } : {}),
                ...(customer.email?.trim() ? { email: customer.email.trim() } : {}),
              },
        }
      : {}),
    ...(input.relatedOrderId ? { related_order_id: input.relatedOrderId } : {}),
    ...(input.note?.trim() ? { customer_note: input.note.trim().slice(0, 500) } : {}),
    ...(input.couponCode ? { coupon_code: input.couponCode } : input.useReward ? { use_reward: true } : {}),
    ...(input.snapCents ? { snap_cents: input.snapCents } : {}),
    ...(input.confirmAfterCutoff ? { confirm_after_cutoff: true } : {}),
    ...(input.confirmAfterCutoff && input.cutoffApprovals
      ? { cutoff_approvals: { ...input.cutoffApprovals.byOutlet }, idempotency_key: input.cutoffApprovals.key }
      : {}),
    groups,
    lines: lines.map((l) => ({
      division_id: l.divisionId,
      offering_id: l.offeringId,
      variant_id: l.variantId,
      quantity: l.quantity,
      modifier_option_ids: [...l.modifierIds],
      ...(l.note ? { notes: l.note } : {}),
    })),
  };
}

/** US phone numbers as typed at the counter, in E.164 (+1…); null when not a phone number. */
export function toE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** A US number the way it is read out: "(713) 555-0142". Anything else stays as it is. */
export function readablePhone(raw: string): string {
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(toE164(raw) ?? "");
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : raw;
}

/**
 * A month's days (null before the 1st) in at most five weeks, so the pickup calendar keeps one
 * height. A sixth week is dropped, or the first when the last has days to choose: pickup is
 * offered 14 days ahead, so never in both.
 */
export function fiveWeeks(cells: readonly (string | null)[], canChoose: (day: string) => boolean): (string | null)[] {
  if (cells.length <= 35) return [...cells];
  const lastWeekOffered = cells.slice(35).some((day) => day !== null && canChoose(day));
  return lastWeekOffered ? cells.slice(7) : cells.slice(0, 35);
}
