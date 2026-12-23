import type { DivisionCode } from "@makola/config";
import Link from "next/link";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockView } from "@/components/admin/stock/StockView";
import { divisionOutlet } from "@/lib/admin/reports-server";
import { loadStockLevels } from "@/lib/admin/stock-server";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Inventory → Stock levels (M3.7, FR-M-15, ADR-080): the division's items that
 * track stock. The database checks inventory.view to see them, inventory.receive to
 * receive and inventory.adjust (with the authenticator code) to adjust and count.
 */
export async function StockPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const outlet = await divisionOutlet(context.client, instances);
  const result = outlet ? await loadStockLevels(context.client, outlet.id) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Stock levels</h1>
            <p className={styles.productsCount}>
              Items that track stock. Sales take stock away; you receive, adjust and count here.
            </p>
          </div>
          <Link className={styles.backLink} href={`/${division}/stock/received`}>
            Stock changes
          </Link>
        </header>
        {result?.ok && outlet ? (
          <StockView levels={result.levels} timeZone={outlet.timeZone} />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">Stock could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
