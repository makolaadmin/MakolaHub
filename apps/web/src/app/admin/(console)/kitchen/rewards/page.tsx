import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { RewardsSettings } from "@/components/admin/promotions/RewardsSettings";
import { loadPromotions } from "@/lib/admin/promotions-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Rewards · Makola Admin" };

/**
 * Admin → Customers → Rewards (M3.5, ADR-079): the Kitchen's points programme. Seen with
 * promotions.view, changed with promotions.manage and the authenticator code.
 */
export default async function RewardsPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances.find((i) => i.division_id)?.division_id;
  const result = divisionId ? await loadPromotions(context.client, divisionId) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result?.ok && result.promotions.program ? (
          <RewardsSettings program={result.promotions.program} canManage={result.promotions.canManage} />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">Rewards could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Rewards are for the Kitchen team. Ask a manager if you need to see them.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
