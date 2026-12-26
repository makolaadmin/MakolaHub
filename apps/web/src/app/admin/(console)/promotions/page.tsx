import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { PromotionsView, type PromotionTab } from "@/components/admin/promotions/PromotionsView";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { loadPromotions } from "@/lib/admin/promotions-server";
import { loadAdverts } from "@/lib/adverts/adverts-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Promotions · Makola Admin" };

const TABS: readonly PromotionTab[] = ["offers", "codes", "banners", "adverts"];

/**
 * Admin → Marketing → Promotions (M3.5, FR-M-10, ADR-079): offers, promo codes,
 * banners and adverts (ADR-136), the Kitchen's and the Store's in one list (ADR-093). The database checks
 * promotions.view to see each division's and promotions.manage (with the authenticator
 * code) to change them.
 */
export default async function PromotionsPage({ searchParams }: PageProps<"/admin/promotions">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "promotions.view" });
  const scopes = await divisionScopes(instances, "promotions.view");
  const [results, adverts] = await Promise.all([
    Promise.all(scopes.map(async ({ code, id }) => ({ code, result: await loadPromotions(context.client, id) }))),
    loadAdverts(context.client),
  ]);
  const sides = results.flatMap(({ code, result }) => (result.ok ? [{ code, promotions: result.promotions }] : []));
  const { tab } = await searchParams;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {/* All of them or none: a list with one division missing would look complete. */}
        {sides.length > 0 && sides.length === results.length ? (
          <PromotionsView
            sides={sides}
            adverts={adverts.ok ? adverts.adverts : null}
            initialTab={TABS.find((t) => t === tab) ?? "offers"}
          />
        ) : (
          <Notice tone="bad">Promotions could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
