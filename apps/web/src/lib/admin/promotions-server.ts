import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import type { CustomerRewards } from "@/components/admin/customers/CustomerPoints";
import { toPromotions, toRewardProgram, type Promotions, type RewardProgram } from "./promotions";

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

/** The one rewards programme (api.reward_program: promotions.view anywhere; ADR-135). */
export async function loadRewardProgram(
  client: StaffContext["client"],
): Promise<{ ok: true; program: RewardProgram } | { ok: false; reason: "forbidden" | "failed" }> {
  const { data, error } = await client.rpc("reward_program");
  if (error || !data) {
    return { ok: false, reason: error?.message.startsWith("MAKOLA_FORBIDDEN") ? "forbidden" : "failed" };
  }
  return { ok: true, program: toRewardProgram(data as Record<string, unknown>) };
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
  const program = raw.program as Json | null;
  return {
    hasAccount: raw.has_account === true,
    canAdjust: raw.can_adjust === true,
    program: program
      ? {
          isActive: program.is_active === true,
          rewardPoints: Number(program.reward_points ?? 0),
          balance: Number(program.balance ?? 0),
          expiresAt: typeof program.expires_at === "string" ? program.expires_at : null,
          activity: ((program.activity as Json[] | null) ?? []).map((a) => ({
            kind: String(a.kind),
            points: Number(a.points ?? 0),
            createdAt: String(a.created_at),
            orderRef: typeof a.order_ref === "string" ? a.order_ref : null,
            reason: typeof a.reason === "string" ? a.reason : null,
            staff: typeof a.staff === "string" ? a.staff : null,
          })),
        }
      : null,
  };
}
