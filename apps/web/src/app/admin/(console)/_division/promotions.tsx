import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { PromotionsView, type PromotionTab } from "@/components/admin/promotions/PromotionsView";
import { loadPromotions } from "@/lib/admin/promotions-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

const TABS: readonly PromotionTab[] = ["offers", "codes", "banners"];

/**
 * Admin → Marketing → Promotions (M3.5, FR-M-10, ADR-079): the division's offers, promo
 * codes and menu banners. The database checks promotions.view to see them and
 * promotions.manage (with the authenticator code) to change them.
 */
export async function PromotionsPage({
  division,
  searchParams,
}: {
  division: DivisionCode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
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
          <Notice tone="warn">
            Promotions are for the {DIVISION_WORDS[division].name} team. Ask a manager if you need to see them.
          </Notice>
        )}
      </div>
    </AdminShell>
  );
}
