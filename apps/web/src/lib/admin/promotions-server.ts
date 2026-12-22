import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import type { CustomerRewards } from "@/components/admin/customers/CustomerPoints";
import { toPromotions, type Promotions } from "./promotions";

export type PromotionsResult = { ok: true; promotions: Promotions } | { ok: false; reason: "forbidden" | "failed" };

/** One division's promotions (api.promotions: promotions.view, at an outlet of the division). */
export async function loadPromotions(client: StaffContext["client"], divisionId: string): Promise<PromotionsResult> {
  const { data, error } = await client.rpc("promotions", { p_division_id: divisionId });
  if (error) {
    return { ok: false, reason: error.message.startsWith("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  }
  const promotions = toPromotions(data as Record<string, unknown>);
  return {
    ok: true,
    promotions: {
      ...promotions,
      banners: promotions.banners.map((b) => ({ ...b, imageUrl: productImageUrl(b.imagePath) })),
    },
  };
}

/** A customer's points for the customer page (api.customer_rewards: customers.view). */
export async function loadCustomerRewards(
  client: StaffContext["client"],
  customerId: string,
): Promise<CustomerRewards | null> {
  const { data, error } = await client.rpc("customer_rewards", { p_customer_id: customerId });
  if (error || !data) return null;
  const raw = data as Record<string, unknown>;
  type Json = Record<string, unknown>;
  return {
    hasAccount: raw.has_account === true,
    canAdjust: raw.can_adjust === true,
    programs: ((raw.programs as Json[] | null) ?? []).map((p) => ({
      divisionCode: String(p.division_code),
      divisionName: String(p.division_name),
      isActive: p.is_active === true,
      rewardPoints: Number(p.reward_points ?? 0),
      balance: Number(p.balance ?? 0),
      expiresAt: typeof p.expires_at === "string" ? p.expires_at : null,
      activity: ((p.activity as Json[] | null) ?? []).map((a) => ({
        kind: String(a.kind),
        points: Number(a.points ?? 0),
        createdAt: String(a.created_at),
        orderRef: typeof a.order_ref === "string" ? a.order_ref : null,
        reason: typeof a.reason === "string" ? a.reason : null,
        staff: typeof a.staff === "string" ? a.staff : null,
      })),
    })),
  };
}
