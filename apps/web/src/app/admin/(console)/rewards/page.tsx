import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { RewardsSettings } from "@/components/admin/promotions/RewardsSettings";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { loadRewardProgram } from "@/lib/admin/promotions-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Rewards · Makola Admin" };

/**
 * Admin → Marketing → Rewards (M3.5, ADR-079, ADR-135): one points programme for the
 * Kitchen and the Store. Seen with promotions.view anywhere; changed only with
 * promotions.manage in every division and the authenticator code.
 */
export default async function RewardsPage() {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const result = await loadRewardProgram(context.client);
  if (!result.ok && result.reason === "forbidden") forbidden();

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result.ok ? (
          <RewardsSettings program={result.program} />
        ) : (
          <Notice tone="bad">Rewards could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
