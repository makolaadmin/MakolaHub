"use server";

import { randomUUID } from "node:crypto";
import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS, adminDivision, refreshDivisions } from "./division-server";
import { ImageRejected, processBannerImage } from "./image";
import { removePictures } from "./pictures";
import { loadPromotions } from "./promotions-server";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Promotions writes (M3.5, ADR-079). The database checks promotions.manage (a manager
 * or the admin, with the authenticator code) and every value; these only shape the
 * request and turn its answer into a sentence.
 */

export interface PromotionActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ").trim();
  const sentence = detail ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}.` : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return sentence || "You don't have permission to do that.";
    case "MAKOLA_INVALID_INPUT":
      return sentence || "Check the details.";
    case "MAKOLA_NOT_FOUND":
      return "It no longer exists. Reload the page.";
    default:
      reportUnexpected("admin/promotion-actions", message);
      return "Something went wrong. Please try again.";
  }
}

/** Each write names its offer, code, banner or division; the database checks promotions.manage there. */
async function call(fn: string, args: Record<string, unknown>): Promise<PromotionActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc(fn as never, args as never);
  if (error) return { ok: false, error: friendly(error.message) };
  refreshDivisions();
  return { ok: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOrNull = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const textOf = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const intOf = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);
const timeOf = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

export interface OfferInput {
  readonly id: string | null;
  readonly label: string;
  readonly kind: "percent" | "amount";
  readonly value: number;
  readonly appliesTo: "all" | "categories" | "dishes";
  readonly categoryIds: readonly string[];
  readonly offeringIds: readonly string[];
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
}

export async function saveOffer(division: string, input: OfferInput): Promise<PromotionActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const id = idOrNull(input.id);
  return call("save_offer", {
    p: {
      ...(id ? { id } : { division_id: scope.divisionId }),
      label: textOf(input.label, 40),
      kind: input.kind === "amount" ? "amount" : "percent",
      value: intOf(input.value),
      applies_to: input.appliesTo,
      category_ids: input.appliesTo === "categories" ? input.categoryIds.filter(idOrNull).slice(0, 100) : [],
      offering_ids: input.appliesTo === "dishes" ? input.offeringIds.filter(idOrNull).slice(0, 200) : [],
      starts_at: timeOf(input.startsAt),
      ends_at: timeOf(input.endsAt),
      is_active: input.isActive === true,
    },
  });
}

export interface CodeInput {
  readonly id: string | null;
  readonly code: string;
  readonly kind: "percent" | "amount";
  readonly value: number;
  readonly minOrderCents: number;
  readonly maxUses: number | null;
  readonly usesPerCustomer: number | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
}

export async function savePromoCode(division: string, input: CodeInput): Promise<PromotionActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const id = idOrNull(input.id);
  return call("save_promo_code", {
    p: {
      ...(id ? { id } : { division_id: scope.divisionId }),
      code: textOf(input.code, 40),
      kind: input.kind === "amount" ? "amount" : "percent",
      value: intOf(input.value),
      min_order_cents: intOf(input.minOrderCents) ?? 0,
      max_uses: intOf(input.maxUses),
      uses_per_customer: intOf(input.usesPerCustomer),
      starts_at: timeOf(input.startsAt),
      ends_at: timeOf(input.endsAt),
      is_active: input.isActive === true,
    },
  });
}

/**
 * A banner, from its form: the fields, and a new photo or "removePhoto". A new photo
 * is processed here (re-encoded, metadata stripped) and stored under the division's
 * banners folder, which only promotions.manage may write (storage policy, 0053).
 */
export async function saveBanner(division: string, form: FormData): Promise<PromotionActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const field = (name: string, max: number) => textOf(form.get(name), max);
  const id = idOrNull(field("id", 36));
  const linkKind = field("linkKind", 10);
  // Read here, never sent by the panel: one left open may name a photo that was replaced since.
  let before: string | null = null;
  if (id) {
    const loaded = await loadPromotions(scope.client, scope.divisionId);
    const banner = loaded.ok ? loaded.promotions.banners.find((b) => b.id === id) : undefined;
    if (!banner) return { ok: false, error: friendly(loaded.ok ? "MAKOLA_NOT_FOUND" : "MAKOLA_FORBIDDEN") };
    before = banner.imagePath;
  }
  let imagePath = before;
  let uploaded: string | null = null;

  const photo = form.get("photo");
  if (photo instanceof File && photo.size > 0) {
    try {
      const image = await processBannerImage(photo);
      uploaded = `banners/${scope.divisionId}/${randomUUID()}.webp`;
      const { error } = await scope.client.storage
        .from("product-images")
        .upload(uploaded, image.data, { contentType: "image/webp", upsert: false });
      if (error)
        return { ok: false, error: "The photo could not be saved. Changing banners needs the authenticator code." };
      imagePath = uploaded;
    } catch (error) {
      if (error instanceof ImageRejected) return { ok: false, error: error.message };
      throw error;
    }
  } else if (field("removePhoto", 1) === "1") {
    imagePath = null;
  }

  const result = await call("save_banner", {
    p: {
      ...(id ? { id } : { division_id: scope.divisionId }),
      title: field("title", 60),
      body: field("body", 140),
      image_path: imagePath,
      link_kind: ["dish", "category"].includes(linkKind) ? linkKind : "none",
      link_offering_id: linkKind === "dish" ? idOrNull(field("linkOfferingId", 36)) : null,
      link_category_id: linkKind === "category" ? idOrNull(field("linkCategoryId", 36)) : null,
      button_label: linkKind === "none" ? "" : field("buttonLabel", 24),
      starts_at: timeOf(field("startsAt", 40)),
      ends_at: timeOf(field("endsAt", 40)),
      is_active: field("isActive", 1) === "1",
    },
  });
  // A photo nobody uses does not stay behind: the new one after a refusal, else the one it replaced.
  if (!result.ok) await removePictures(scope.client, [uploaded]);
  else if (before !== imagePath) await removePictures(scope.client, [before]);
  return result;
}

type Kind = "offer" | "code" | "banner";
const KINDS: readonly Kind[] = ["offer", "code", "banner"];

export async function setPromotionActive(kind: Kind, id: string, active: boolean): Promise<PromotionActionResult> {
  if (!KINDS.includes(kind) || !idOrNull(id)) return { ok: false, error: "Reload the page and try again." };
  return call("set_promotion_active", { p_kind: kind, p_id: id, p_active: active === true });
}

export async function archivePromotion(kind: Kind, id: string): Promise<PromotionActionResult> {
  if (!KINDS.includes(kind) || !idOrNull(id)) return { ok: false, error: "Reload the page and try again." };
  return call("archive_promotion", { p_kind: kind, p_id: id });
}

export async function moveBanner(id: string, direction: -1 | 1): Promise<PromotionActionResult> {
  if (!idOrNull(id) || (direction !== -1 && direction !== 1)) return { ok: false, error: "Reload the page." };
  return call("move_banner", { p_id: id, p_direction: direction });
}

export interface RewardProgramInput {
  readonly isActive: boolean;
  readonly pointsPerDollar: number;
  readonly rewardPoints: number;
  readonly rewardValueCents: number;
}

/** The one rewards programme (ADR-135): promotions.manage in every division, checked in SQL. */
export async function saveRewardProgram(input: RewardProgramInput): Promise<PromotionActionResult> {
  return call("save_reward_program", {
    p: {
      is_active: input.isActive === true,
      points_per_dollar: intOf(input.pointsPerDollar),
      reward_points: intOf(input.rewardPoints),
      reward_value_cents: intOf(input.rewardValueCents),
    },
  });
}

/** Points by hand on a customer's page (customers.manage, with the authenticator code). */
export async function adjustRewardPoints(input: {
  customerId: string;
  points: number;
  reason: string;
}): Promise<PromotionActionResult> {
  if (!idOrNull(input.customerId)) return { ok: false, error: "Reload the page and try again." };
  return call("adjust_reward_points", {
    p_customer_id: input.customerId,
    p_points: intOf(input.points),
    p_reason: textOf(input.reason, 200),
  });
}
