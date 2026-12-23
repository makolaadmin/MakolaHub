import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockHistoryView } from "@/components/admin/stock/StockHistoryView";
import { DIVISION_WORDS, showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { historyTab } from "@/lib/admin/stock";
import { loadStockHistory, stockOutlets } from "@/lib/admin/stock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Stock history · Makola Admin" };

/**
 * Admin → Inventory → Stock history (ADR-080, ADR-092): what changed the stock, newest first:
 * received, adjusted, counted, sold, or all of it, for the Kitchen and the Store together or
 * one of them (ADR-093). Changes are made on Stock levels.
 */
export default async function StockHistoryPage({ searchParams }: PageProps<"/admin/stock/history">) {
  const params = await searchParams;
  const tab = historyTab(params.kind);
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const outlets = await stockOutlets(context.client, instances);
  const divisions = outlets.map((o) => o.division);
  const show = showOf(params.show, divisions);
  const chosen = outlets
    .filter((o) => show === "all" || o.division === show)
    .map(({ id, division }) => ({ id, division }));
  const result = chosen.length ? await loadStockHistory(context.client, chosen, { kind: tab.kind ?? undefined }) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Stock history</h1>
            <p className={styles.productsCount}>
              {divisions.length
                ? `Stock changes at the ${divisions.map((d) => DIVISION_WORDS[d].name).join(" and the ")}, newest first`
                : "Stock changes, newest first"}
            </p>
          </div>
        </header>
        {!outlets[0] || !result ? (
          <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
        ) : !result.ok ? (
          <Notice tone="bad">Stock changes could not be loaded. Try again in a moment.</Notice>
        ) : (
          <StockHistoryView
            divisions={divisions}
            outlets={chosen}
            show={show}
            tab={tab.slug}
            rows={result.rows}
            more={result.more}
            timeZone={outlets[0].timeZone}
          />
        )}
      </div>
    </AdminShell>
  );
}
