/**
 * Promotions in Admin (M3.5, ADR-079): offers, promo codes and banners of one division,
 * as api.promotions returns them, the one rewards programme (ADR-135), and the plain
 * words the pages use for them. The database decides every value and permission.
 */

import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS } from "./division";

export type PromotionState = "live" | "scheduled" | "ended" | "off" | "used_up";
export type SavingKind = "percent" | "amount";

export interface Offer {
  readonly id: string;
  readonly label: string;
  readonly kind: SavingKind;
  readonly value: number;
  readonly appliesTo: "all" | "categories" | "dishes";
  readonly categoryIds: readonly string[];
  readonly offeringIds: readonly string[];
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly state: PromotionState;
}

export interface PromoCode {
  readonly id: string;
  readonly code: string;
  readonly kind: SavingKind;
  readonly value: number;
  readonly minOrderCents: number;
  readonly maxUses: number | null;
  readonly usesPerCustomer: number | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly state: PromotionState;
  readonly uses: number;
  /** Used on an order at least once: its code and saving can no longer change. */
  readonly locked: boolean;
}

export interface Banner {
  readonly id: string;
  readonly title: string;
  readonly body: string | null;
  readonly imagePath: string | null;
  /** The photo's public URL (filled on the server). */
  readonly imageUrl: string | null;
  readonly buttonLabel: string | null;
  readonly linkKind: "none" | "dish" | "category";
  readonly linkOfferingId: string | null;
  readonly linkCategoryId: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly state: PromotionState;
}

export interface RewardProgram {
  readonly isActive: boolean;
  readonly pointsPerDollar: number;
  readonly rewardPoints: number;
  readonly rewardValueCents: number;
  readonly members: number;
  readonly pointsOut: number;
  /** promotions.manage in every division: the programme is the whole business's. */
  readonly canManage: boolean;
}

export interface Promotions {
  readonly divisionId: string;
  readonly divisionName: string;
  readonly canManage: boolean;
  readonly offers: readonly Offer[];
  readonly codes: readonly PromoCode[];
  readonly banners: readonly Banner[];
  readonly categories: readonly { readonly id: string; readonly name: string }[];
  readonly dishes: readonly { readonly id: string; readonly name: string }[];
}

/** One division's promotions on the page that lists the Kitchen's and the Store's together (ADR-093). */
export interface PromotionSide {
  readonly code: DivisionCode;
  readonly promotions: Promotions;
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => Number(v ?? 0);
const ids = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

export function toPromotions(raw: Json): Promotions {
  const division = (raw.division as Json | null) ?? {};
  return {
    divisionId: String(division.id ?? ""),
    divisionName: String(division.name ?? ""),
    canManage: raw.can_manage === true,
    offers: ((raw.offers as Json[] | null) ?? []).map((o) => ({
      id: String(o.id),
      label: String(o.label),
      kind: o.kind as SavingKind,
      value: num(o.value),
      appliesTo: o.applies_to as Offer["appliesTo"],
      categoryIds: ids(o.category_ids),
      offeringIds: ids(o.offering_ids),
      startsAt: str(o.starts_at),
      endsAt: str(o.ends_at),
      isActive: o.is_active === true,
      state: o.state as PromotionState,
    })),
    codes: ((raw.codes as Json[] | null) ?? []).map((c) => ({
      id: String(c.id),
      code: String(c.code),
      kind: c.kind as SavingKind,
      value: num(c.value),
      minOrderCents: num(c.min_order_cents),
      maxUses: c.max_uses == null ? null : num(c.max_uses),
      usesPerCustomer: c.uses_per_customer == null ? null : num(c.uses_per_customer),
      startsAt: str(c.starts_at),
      endsAt: str(c.ends_at),
      isActive: c.is_active === true,
      state: c.state as PromotionState,
      uses: num(c.uses),
      locked: c.locked === true,
    })),
    banners: ((raw.banners as Json[] | null) ?? []).map((b) => ({
      id: String(b.id),
      title: String(b.title),
      body: str(b.body),
      imagePath: str(b.image_path),
      imageUrl: null,
      buttonLabel: str(b.button_label),
      linkKind: (b.link_kind as Banner["linkKind"]) ?? "none",
      linkOfferingId: str(b.link_offering_id),
      linkCategoryId: str(b.link_category_id),
      startsAt: str(b.starts_at),
      endsAt: str(b.ends_at),
      isActive: b.is_active === true,
      state: b.state as PromotionState,
    })),
    categories: ((raw.categories as Json[] | null) ?? []).map((c) => ({ id: String(c.id), name: String(c.name) })),
    dishes: ((raw.dishes as Json[] | null) ?? []).map((d) => ({ id: String(d.id), name: String(d.name) })),
  };
}

/** api.reward_program: the one programme for Kitchen and Store (ADR-135). */
export function toRewardProgram(raw: Json): RewardProgram {
  return {
    isActive: raw.is_active === true,
    pointsPerDollar: num(raw.points_per_dollar),
    rewardPoints: num(raw.reward_points),
    rewardValueCents: num(raw.reward_value_cents),
    members: num(raw.members),
    pointsOut: num(raw.points_out),
    canManage: raw.can_manage === true,
  };
}

export const STATE_LABEL: Record<PromotionState, string> = {
  live: "Live",
  scheduled: "Scheduled",
  ended: "Ended",
  off: "Off",
  used_up: "Used up",
};

export const STATE_TONE: Record<PromotionState, "good" | "info" | "neutral" | "warn"> = {
  live: "good",
  scheduled: "info",
  ended: "neutral",
  off: "neutral",
  used_up: "warn",
};

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** "20% off" or "$2.00 off". */
export function savingText(kind: SavingKind, value: number): string {
  return kind === "percent" ? `${value}% off` : `${formatMoney(value)} off`;
}

/** What an offer is for, in words: "All dishes", "Grill, Rice", "3 dishes" ("products" in the Store). */
export function appliesText(
  offer: Offer,
  categories: Promotions["categories"],
  words: { readonly item: string; readonly items: string } = DIVISION_WORDS.kitchen,
): string {
  if (offer.appliesTo === "all") return `All ${words.items}`;
  if (offer.appliesTo === "dishes") {
    return `${offer.offeringIds.length} ${offer.offeringIds.length === 1 ? words.item : words.items}`;
  }
  const names = offer.categoryIds.map((id) => categories.find((c) => c.id === id)?.name).filter(Boolean);
  return names.length ? names.join(", ") : "Categories";
}

/** A code's limits in words, short enough for its column: "Min $20.00 · 2 of 5 used". */
export function codeLimitsText(code: PromoCode): string {
  return [
    code.minOrderCents > 0 ? `Min ${formatMoney(code.minOrderCents)}` : null,
    code.maxUses === null ? `${code.uses} used` : `${code.uses} of ${code.maxUses} used`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The dates in words, in the business's time zone: "Always", "From Mar 7", "Until Mar 9", "Mar 7 – Mar 9". */
export function datesText(startsAt: string | null, endsAt: string | null, timeZone = "America/Chicago"): string {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });
  if (!startsAt && !endsAt) return "Always";
  if (startsAt && !endsAt) return `From ${day.format(new Date(startsAt))}`;
  if (!startsAt && endsAt) return `Until ${day.format(new Date(endsAt))}`;
  return `${day.format(new Date(startsAt!))} – ${day.format(new Date(endsAt!))}`;
}

/** An ISO time as the panel's date and time fields hold it, "2026-12-24T09:00", in the browser's time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

/** Such a value (browser time) as ISO, or null when empty or not a time. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * A money field as cents: "12.99", "$5", "5.5" → 1299, 500, 550. Null when it is not
 * an amount with at most two decimals.
 */
export function parseMoney(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** A whole number field, or null when empty; NaN when it is not a whole number. */
export function parseCount(value: string): number | null {
  const clean = value.trim();
  if (!clean) return null;
  return /^\d{1,7}$/.test(clean) ? Number(clean) : Number.NaN;
}
