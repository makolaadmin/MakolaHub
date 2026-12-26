import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createEphemeralClient, type ApiClient } from "@makola/auth/server";
import { isAppLive, readPublicEnv } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { readCartLines, viewCart, type CartUnavailableLine, type CartViewLine } from "@/lib/cart/cart";
import { lineKey, type CartLine } from "@/lib/cart/codec";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { jointPickup, type JointPickup, type PickupTimes } from "./pickup";

/**
 * The checkout (roadmap M2.4 and M5.3, UI_UX §5.8, ADR-057): one order for everything in
 * the cart, with one part per division. The order is built from the cart
 * cookie and the catalogue only: the browser sends a pickup time, contact details
 * and the total it was shown, never a price, line, division or group. `api.quote_cart`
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

/** The signed-in customer's points, when a division in the order has a rewards programme on. */
export interface CheckoutRewards {
  readonly balance: number;
  readonly rewardPoints: number;
  readonly rewardValueCents: number;
}

export type { JointPickup } from "./pickup";

const divisionIds = cache(async (): Promise<Record<DivisionCode, string>> => {
  const { data, error } = await createEphemeralClient()
    .schema("public")
    .from("divisions")
    .select("id, code")
    .in("code", ["kitchen", "store"]);
  const id = (code: DivisionCode) => {
    const found = data?.find((d) => d.code === code);
    if (!found) throw new Error(`checkout: no ${code} division (${error?.message ?? "missing"})`);
    return found.id;
  };
  return { kitchen: id("kitchen"), store: id("store") };
});

/**
 * How long a ready pickup order waits before it is cancelled as not collected
 * (ADR-052), by division. One outlet each today; per outlet when there are more.
 */
export const collectionMinutes = cache(async (): Promise<Partial<Record<DivisionCode, number>>> => {
  const ids = await divisionIds();
  const { data } = await createEphemeralClient()
    .schema("public")
    .from("division_locations")
    .select("division_id, collection_deadline_minutes")
    .order("id");
  const minutes = (code: DivisionCode) =>
    data?.find((d) => d.division_id === ids[code])?.collection_deadline_minutes ?? undefined;
  return { kitchen: minutes("kitchen"), store: minutes("store") };
});

/** Which of these offerings a guest can read: sold online, even when sold out now. */
async function readableOfferings(offeringIds: readonly string[]): Promise<Set<string>> {
  if (offeringIds.length === 0) return new Set();
  const { data } = await createEphemeralClient()
    .schema("public")
    .from("division_offerings")
    .select("id")
    .in("id", [...new Set(offeringIds)]);
  return new Set((data ?? []).map((o) => o.id));
}

/** The divisions, besides those already looked at, that take no online orders now. */
async function divisionsOff(seen: readonly DivisionCode[]): Promise<DivisionCode[]> {
  const others = (["kitchen", "store"] as const).filter((d) => !seen.includes(d));
  const times = await Promise.all(others.map((d) => (isAppLive(d) ? pickupTimes(d) : null)));
  return others.filter((_, index) => times[index] === null);
}

/** A cart line with what the catalogue says about it. */
export interface CheckoutItem {
  readonly division: DivisionCode;
  readonly line: CartLine;
  readonly view: CartViewLine;
}

export interface CheckoutCart {
  /** What the order takes, Kitchen first; the order's lines are in this order. */
  readonly items: readonly CheckoutItem[];
  readonly divisions: readonly DivisionCode[];
  /** Divisions that take no online orders: their items stay in the cart (ADR-057 §6). */
  readonly heldBack: readonly DivisionCode[];
  /** The cart's items that stay in it after the order. */
  readonly staying: readonly CartLine[];
  readonly stayingViews: readonly CartViewLine[];
  /** Lines left out because they are sold out or gone. */
  readonly removed: number;
  /** Those lines, named (FR-C-13, MAK-015). */
  readonly leftOut: readonly CartUnavailableLine[];
  /** Null when nothing can be ordered. */
  readonly pickup: JointPickup | null;
}

/**
 * The cart as the checkout takes it. The server decides each line's division from the
 * catalogue, and which divisions can be ordered from; the browser never says.
 */
export async function checkoutCart(): Promise<CheckoutCart> {
  const lines = await readCartLines();
  const view = await viewCart(lines);
  const lineByKey = new Map(lines.map((l) => [lineKey(l), l]));
  const parts = await Promise.all(
    view.groups.map(async (group) => ({
      division: group.division,
      items: group.lines.flatMap((v): CheckoutItem[] => {
        const line = lineByKey.get(v.key);
        return line ? [{ division: group.division, line, view: v }] : [];
      }),
      times: isAppLive(group.division) ? await pickupTimes(group.division) : null,
    })),
  );
  const open = parts.flatMap((p) => (p.times ? [{ ...p, times: p.times }] : []));
  const closed = parts.filter((p) => !p.times);
  // While a division's online ordering is off, guests cannot read its items at all. They are
  // not sold out (a sold-out item can still be read), so they stay in the cart too.
  const known = new Set(parts.flatMap((p) => p.items.map((i) => lineKey(i.line))));
  const missing = lines.filter((l) => !known.has(lineKey(l)));
  const readable = await readableOfferings(missing.map((l) => l.offeringId));
  const hidden = missing.filter((l) => !readable.has(l.offeringId));
  const off = hidden.length > 0 ? await divisionsOff(parts.map((p) => p.division)) : [];
  const waiting = off.length > 0 ? hidden : [];
  const waitingKeys = new Set(waiting.map(lineKey));
  return {
    items: open.flatMap((p) => p.items),
    divisions: open.map((p) => p.division),
    heldBack: [...closed.map((p) => p.division), ...off],
    staying: [...closed.flatMap((p) => p.items.map((i) => i.line)), ...waiting],
    stayingViews: closed.flatMap((p) => p.items.map((i) => i.view)),
    removed: missing.length - waiting.length,
    leftOut: view.unavailable.filter((u) => !waitingKeys.has(u.key)),
    pickup: jointPickup(open),
  };
}

export interface OrderPayloadInput {
  readonly items: readonly CheckoutItem[];
  readonly scheduledFor: string | null;
  readonly saving?: SavingChoice | null;
}

/** The parts of an order both the quote and the order need: one group per division (ADR-007). */
export async function orderBody({ items, scheduledFor, saving }: OrderPayloadInput) {
  const ids = await divisionIds();
  return {
    ...(saving?.code ? { coupon_code: saving.code } : {}),
    ...(saving?.useReward ? { use_reward: true } : {}),
    channel: "online",
    origin_app: "landing",
    groups: [...new Set(items.map((i) => i.division))].map((division) => ({
      division_id: ids[division],
      method: "pickup",
      ...(scheduledFor ? { scheduled_for: scheduledFor } : {}),
    })),
    lines: items.map(({ division, line }) => ({
      division_id: ids[division],
      offering_id: line.offeringId,
      variant_id: line.variantId,
      quantity: line.quantity,
      modifier_option_ids: [...line.modifierIds],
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

export async function quoteOrder(client: ApiClient, input: OrderPayloadInput): Promise<QuoteResult> {
  const { data, error } = await client.rpc("quote_cart", { p: await orderBody(input) });
  if (error) return { ok: false, message: orderErrorMessage(error.message) };
  return { ok: true, quote: toQuote(data as Json) };
}

/**
 * Whether checkout offers Pay now (ADR-074): every division in the order takes cards, the
 * server has Stripe, and the total reaches Stripe's minimum. `null` when it is off.
 */
export async function cardPayment(
  divisions: readonly DivisionCode[],
  configured: boolean,
  totalCents: number,
  minimumCents: number,
): Promise<{ readonly available: boolean; readonly minutes: number } | null> {
  if (!configured) return null;
  const offers = await Promise.all(
    divisions.map(async (division) => {
      const { data } = await createEphemeralClient().rpc("card_payments_offered", { p_division_code: division });
      return data as { enabled?: boolean; minutes?: number } | null;
    }),
  );
  if (offers.length === 0 || !offers.every((o) => o?.enabled)) return null;
  return {
    available: totalCents >= minimumCents,
    minutes: Math.min(...offers.map((o) => Number(o?.minutes ?? 30))),
  };
}

/**
 * The customer's points for this order (api.my_rewards); null when the programme is off.
 * One programme for the whole business (ADR-135): Kitchen and Store share the balance.
 */
export async function orderRewards(client: ApiClient): Promise<CheckoutRewards | null> {
  const { data, error } = await client.rpc("my_rewards");
  if (error || !data) return null;
  const program = (data as Json).program as Json | null;
  if (!program || program.is_active !== true) return null;
  return {
    balance: Number(program.balance ?? 0),
    rewardPoints: Number(program.reward_points ?? 0),
    rewardValueCents: Number(program.reward_value_cents ?? 0),
  };
}

/** Null when the division takes no online pickup orders. Also read by the menus (OrderingNotice). */
export async function pickupTimes(division: DivisionCode): Promise<PickupTimes | null> {
  const { data, error } = await createEphemeralClient().rpc("pickup_times", { p_division: division, p_days: 3 });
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
      return "We are not taking orders for that time. Choose another pickup time.";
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
      // 0137 (ADR-130): many guests at once at the location.
      if (message.includes("guest checkout is busy")) {
        return "Guest checkout is very busy right now. Please try again in a few minutes, sign in, or call us.";
      }
      // 0051: eight online orders an hour for one customer, email or phone; 0137: ten guest
      // orders an hour from one connection.
      return "You have placed several orders in the last hour. Please wait a little, or call us.";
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
