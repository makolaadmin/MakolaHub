import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createEphemeralClient, type ApiClient } from "@makola/auth/server";
import { readPublicEnv } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { getOfferings } from "@/lib/catalogue/catalogue";
import type { CartLine } from "@/lib/cart/codec";

/**
 * Kitchen checkout (roadmap M2.4, UI_UX §5.8). The order is built from the cart
 * cookie and the catalogue only: the browser sends a pickup time, contact details
 * and the total it was shown, never a price, line or division. `api.quote_cart`
 * and `api.place_order` price everything again (ADR-005, FR-C-11, FR-C-19).
 */

export interface QuoteLine {
  readonly name: string;
  readonly variantName: string | null;
  readonly quantity: number;
  readonly lineSubtotalCents: number;
  /** The offer on the line (ADR-079): what it takes off, and its name. */
  readonly lineDiscountCents: number;
  readonly offerLabel: string | null;
  /** Chosen options, by name ("Fish", "Extra pepper"). */
  readonly modifiers: readonly string[];
}

export interface Quote {
  readonly locationId: string;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly taxCents: number;
  readonly feeCents: number;
  readonly totalCents: number;
  readonly lines: readonly QuoteLine[];
  /** What offers took off the lines; discountCents also counts the code or reward. */
  readonly offersCents: number;
  /** A promo code: applied, or kept out because the offers save more (ADR-079). */
  readonly code: { readonly code: string; readonly applied: boolean; readonly amountCents: number } | null;
  readonly reward: { readonly points: number; readonly amountCents: number } | null;
}

/** The code or points the customer chose; the database decides what they are worth. */
export interface SavingChoice {
  readonly code?: string;
  readonly useReward?: boolean;
}

export { normalizeCode } from "./codes";

/** The signed-in customer's Kitchen points, when the Kitchen has a rewards programme on. */
export interface CheckoutRewards {
  readonly balance: number;
  readonly rewardPoints: number;
  readonly rewardValueCents: number;
}

export interface PickupTimes {
  readonly timezone: string;
  readonly asap: boolean;
  readonly paused: boolean;
  readonly prepMinutesMin: number;
  readonly prepMinutesMax: number;
  readonly slots: readonly string[];
}

export const kitchenDivisionId = cache(async (): Promise<string> => {
  const { data, error } = await createEphemeralClient()
    .schema("public")
    .from("divisions")
    .select("id")
    .eq("code", "kitchen")
    .single();
  if (error || !data) throw new Error(`checkout: no Kitchen division (${error?.message ?? "missing"})`);
  return data.id;
});

/**
 * How long a ready Kitchen pickup order waits before it is cancelled as not
 * collected (ADR-052). One Kitchen outlet today; per outlet when there are more.
 */
export const kitchenCollectionMinutes = cache(async (): Promise<number | null> => {
  const { data } = await createEphemeralClient()
    .schema("public")
    .from("division_locations")
    .select("collection_deadline_minutes")
    .eq("division_id", await kitchenDivisionId())
    .order("id")
    .limit(1)
    .maybeSingle();
  return data?.collection_deadline_minutes ?? null;
});

/** The cart's Kitchen lines (the Store's own checkout arrives in Phase 5) and how many Store lines stay behind. */
export async function splitKitchenLines(lines: readonly CartLine[]): Promise<{ kitchen: CartLine[]; other: number }> {
  const items = await getOfferings([...new Set(lines.map((l) => l.offeringId))]);
  const kitchenIds = new Set(items.filter((i) => i.division === "kitchen").map((i) => i.offeringId));
  const kitchen = lines.filter((l) => kitchenIds.has(l.offeringId));
  return { kitchen, other: lines.length - kitchen.length };
}

export interface OrderPayloadInput {
  readonly divisionId: string;
  readonly lines: readonly CartLine[];
  readonly scheduledFor: string | null;
  readonly saving?: SavingChoice | null;
}

/** The parts of an order both the quote and the order need. */
export function orderBody({ divisionId, lines, scheduledFor, saving }: OrderPayloadInput) {
  return {
    ...(saving?.code ? { coupon_code: saving.code } : {}),
    ...(saving?.useReward ? { use_reward: true } : {}),
    channel: "online",
    origin_app: "kitchen",
    groups: [{ division_id: divisionId, method: "pickup", ...(scheduledFor ? { scheduled_for: scheduledFor } : {}) }],
    lines: lines.map((l) => ({
      division_id: divisionId,
      offering_id: l.offeringId,
      variant_id: l.variantId,
      quantity: l.quantity,
      modifier_option_ids: [...l.modifierIds],
    })),
  };
}

type Json = Record<string, unknown>;

export function toQuote(raw: Json): Quote {
  const n = (v: unknown) => Number(v ?? 0);
  return {
    locationId: String(raw.location_id),
    subtotalCents: n(raw.subtotal_cents),
    discountCents: n(raw.discount_cents),
    taxCents: n(raw.tax_cents),
    feeCents: n(raw.fee_cents),
    totalCents: n(raw.total_cents),
    offersCents: n((raw.savings as Json | null)?.offers_cents),
    code: (() => {
      const code = (raw.savings as Json | null)?.code as Json | null | undefined;
      return code
        ? { code: String(code.code), applied: code.status === "applied", amountCents: n(code.amount_cents) }
        : null;
    })(),
    reward: (() => {
      const reward = (raw.savings as Json | null)?.reward as Json | null | undefined;
      return reward ? { points: n(reward.points), amountCents: n(reward.amount_cents) } : null;
    })(),
    lines: ((raw.lines as Json[] | null) ?? []).map((l) => ({
      name: String(l.name),
      variantName: (l.variant_name as string | null) ?? null,
      quantity: n(l.quantity),
      lineSubtotalCents: n(l.line_subtotal_cents),
      lineDiscountCents: n(l.line_discount_cents),
      offerLabel: (l.offer_label as string | null) ?? null,
      modifiers: ((l.modifiers as Json[] | null) ?? []).map((m) => String(m.option_name ?? "")).filter(Boolean),
    })),
  };
}

export type QuoteResult =
  { readonly ok: true; readonly quote: Quote } | { readonly ok: false; readonly message: string };

export async function quoteKitchen(client: ApiClient, input: OrderPayloadInput): Promise<QuoteResult> {
  const { data, error } = await client.rpc("quote_cart", { p: orderBody(input) });
  if (error) return { ok: false, message: orderErrorMessage(error.message) };
  return { ok: true, quote: toQuote(data as Json) };
}

/**
 * Whether checkout offers Pay now (ADR-074): the Kitchen takes cards, the server has
 * Stripe, and the total reaches Stripe's minimum. `null` when card payment is off.
 */
export async function kitchenCardPayment(
  configured: boolean,
  totalCents: number,
  minimumCents: number,
): Promise<{ readonly available: boolean; readonly minutes: number } | null> {
  if (!configured) return null;
  const { data } = await createEphemeralClient().rpc("card_payments_offered", { p_division_code: "kitchen" });
  const offered = data as { enabled?: boolean; minutes?: number } | null;
  if (!offered?.enabled) return null;
  return { available: totalCents >= minimumCents, minutes: Number(offered.minutes ?? 30) };
}

/** The customer's Kitchen points (api.my_rewards); null when the programme is off. */
export async function kitchenRewards(client: ApiClient): Promise<CheckoutRewards | null> {
  const { data, error } = await client.rpc("my_rewards");
  if (error || !data) return null;
  const programs = ((data as Json).programs as Json[] | null) ?? [];
  const kitchen = programs.find((p) => p.division_code === "kitchen" && p.is_active === true);
  if (!kitchen) return null;
  return {
    balance: Number(kitchen.balance ?? 0),
    rewardPoints: Number(kitchen.reward_points ?? 0),
    rewardValueCents: Number(kitchen.reward_value_cents ?? 0),
  };
}

export async function kitchenPickupTimes(): Promise<PickupTimes | null> {
  const { data, error } = await createEphemeralClient().rpc("pickup_times", { p_division: "kitchen", p_days: 3 });
  if (error || !data) return null;
  const raw = data as Json;
  return {
    timezone: String(raw.timezone),
    asap: raw.asap === true,
    paused: raw.paused === true,
    prepMinutesMin: Number(raw.prep_minutes_min ?? 0),
    prepMinutesMax: Number(raw.prep_minutes_max ?? 0),
    slots: ((raw.slots as string[] | null) ?? []).map((s) => new Date(s).toISOString()),
  };
}

export interface PickupLocation {
  readonly name: string;
  readonly address: string;
}

export async function pickupLocation(id: string): Promise<PickupLocation | null> {
  const { data } = await createEphemeralClient()
    .schema("public")
    .from("locations")
    .select("name, address_line1, city, region, postal_code")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return { name: data.name, address: `${data.address_line1}, ${data.city}, ${data.region} ${data.postal_code}` };
}

/** What the customer reads for an order-core error. */
export function orderErrorMessage(message: string): string {
  switch (makolaErrorCode(message)) {
    case "OUTLET_CLOSED":
      return "The Kitchen is not taking orders for that time. Choose another pickup time.";
    case "ITEM_UNAVAILABLE":
    case "OUT_OF_STOCK":
      return "Something in your order is no longer available. Check your cart and try again.";
    case "FORBIDDEN":
      if (message.includes("card payment is not available")) {
        return "Paying online is not available right now. Choose Pay at pickup.";
      }
      // A blocked customer (ADR-072): online only, so point them to the counter.
      if (message.includes("cannot place orders")) {
        return "We can't take online orders for these details. Please order at the counter.";
      }
      return "This order cannot be placed from this account. Sign in again, or check out as a guest.";
    case "INVALID_INPUT":
      return "Some details are not valid. Check them and try again.";
    case "IDEMPOTENCY_CONFLICT":
      return "Your order changed while it was being sent. Review it and place it again.";
    case "CODE_REJECTED":
      return codeRejectedMessage(message);
    case "RATE_LIMITED":
      // 0051: eight online orders an hour for one customer, email or phone.
      return "You have placed several orders in the last hour. Please wait a little, or call the Kitchen.";
    default:
      return "We could not place your order. Nothing was charged. Please try again.";
  }
}

/**
 * Why a code or points were refused, from the database's message ("MAKOLA_CODE_REJECTED:
 * this code needs an order of at least 2000 cents" → "This code needs an order of at
 * least $20.00.").
 */
export function codeRejectedMessage(message: string): string {
  const reason = message.replace(/^MAKOLA_CODE_REJECTED:\s*/, "").trim();
  const text = reason.replace(/(\d+) cents/g, (_, cents: string) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(cents) / 100),
  );
  if (!text) return "This code cannot be used.";
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}`;
}

/** The total in a MAKOLA_PRICE_CHANGED message ("the total is now 1234 cents"). */
export function changedTotal(message: string): number | null {
  const match = /the total is now (\d+) cents/.exec(message);
  return match ? Number(match[1]) : null;
}

// ---------------------------------------------------------------------------
// Guest orders: the browser that placed an order keeps its tracking token in an
// HttpOnly cookie, so the confirmation page needs no token in its URL.
// ---------------------------------------------------------------------------
export const GUEST_ORDERS_COOKIE = "mk-orders";
const GUEST_ORDERS_MAX = 5;
const TOKEN = /^[0-9a-f]{64}$/;
const REF = /^[A-Z0-9]{1,8}-\d{6}-\d{1,6}$/;

export function isOrderRef(value: string): boolean {
  return REF.test(value);
}

export function isOrderToken(value: string): boolean {
  return TOKEN.test(value);
}

export function decodeGuestOrders(value: string | undefined): Array<{ ref: string; token: string }> {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (e): e is { r: string; t: string } =>
          typeof e?.r === "string" && typeof e?.t === "string" && REF.test(e.r) && TOKEN.test(e.t),
      )
      .slice(0, GUEST_ORDERS_MAX)
      .map((e) => ({ ref: e.r, token: e.t }));
  } catch {
    return [];
  }
}

export function encodeGuestOrders(list: ReadonlyArray<{ ref: string; token: string }>): string {
  return Buffer.from(
    JSON.stringify(list.slice(0, GUEST_ORDERS_MAX).map((e) => ({ r: e.ref, t: e.token }))),
    "utf8",
  ).toString("base64url");
}

export async function guestTokenFor(ref: string): Promise<string | null> {
  const list = decodeGuestOrders((await cookies()).get(GUEST_ORDERS_COOKIE)?.value);
  return list.find((e) => e.ref === ref)?.token ?? null;
}

export async function rememberGuestOrder(ref: string, token: string): Promise<void> {
  const store = await cookies();
  const list = decodeGuestOrders(store.get(GUEST_ORDERS_COOKIE)?.value).filter((e) => e.ref !== ref);
  store.set(GUEST_ORDERS_COOKIE, encodeGuestOrders([{ ref, token }, ...list]), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: readPublicEnv().scheme === "https",
    maxAge: 60 * 60 * 24 * 30,
  });
}
