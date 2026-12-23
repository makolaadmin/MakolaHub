import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockHistoryView } from "@/components/admin/stock/StockHistoryView";
import { divisionOutlet } from "@/lib/admin/reports-server";
import { historyTab } from "@/lib/admin/stock";
import { loadStockActivity } from "@/lib/admin/stock-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Inventory → Stock history (ADR-080, ADR-092): what changed the division's stock,
 * newest first: received, adjusted, counted, sold, or all of it. Changes are made on Stock levels.
 */
export async function StockHistoryPage({
  division,
  searchParams,
}: {
  division: DivisionCode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tab = historyTab((await searchParams).show);
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const outlet = await divisionOutlet(context.client, instances);
  const result = outlet ? await loadStockActivity(context.client, outlet.id, { kind: tab.kind ?? undefined }) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Stock history</h1>
            <p className={styles.productsCount}>Stock changes at the {DIVISION_WORDS[division].name}, newest first</p>
          </div>
        </header>
        {result?.ok && outlet ? (
          <StockHistoryView
            key={tab.slug}
            outletId={outlet.id}
            show={tab.slug}
            rows={result.rows}
            more={result.more}
            timeZone={outlet.timeZone}
          />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">Stock changes could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
