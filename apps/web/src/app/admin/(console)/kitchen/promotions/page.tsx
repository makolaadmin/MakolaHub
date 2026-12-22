import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { PromotionsView, type PromotionTab } from "@/components/admin/promotions/PromotionsView";
import { loadPromotions } from "@/lib/admin/promotions-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Promotions · Makola Admin" };

const TABS: readonly PromotionTab[] = ["offers", "codes", "banners"];

/**
 * Admin → Customers → Promotions (M3.5, FR-M-10, ADR-079): the Kitchen's offers, promo
 * codes and menu banners. The database checks promotions.view to see them and
 * promotions.manage (with the authenticator code) to change them.
 */
export default async function PromotionsPage({ searchParams }: PageProps<"/admin/kitchen/promotions">) {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances.find((i) => i.division_id)?.division_id;
  const result = divisionId ? await loadPromotions(context.client, divisionId) : null;
  const tab = (await searchParams).tab;
  const initialTab = TABS.find((t) => t === tab) ?? "offers";

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result?.ok ? (
          <PromotionsView promotions={result.promotions} initialTab={initialTab} />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">Promotions could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Promotions are for the Kitchen team. Ask a manager if you need to see them.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
