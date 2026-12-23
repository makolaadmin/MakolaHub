import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockView } from "@/components/admin/stock/StockView";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { loadStockLevels, stockOutlets } from "@/lib/admin/stock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Stock levels · Makola Admin" };

/**
 * Admin → Inventory → Stock levels (M3.7, FR-M-15, ADR-080): the items that track stock, the
 * Kitchen's and the Store's in one list (ADR-093). The database checks inventory.view to see
 * them, inventory.receive to receive and inventory.adjust (with the authenticator code) to
 * adjust and count, at each outlet.
 */
export default async function StockPage() {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const outlets = await stockOutlets(context.client, instances);
  const read = await Promise.all(
    outlets.map(async (o) => ({ ...o, result: await loadStockLevels(context.client, o.id) })),
  );
  const stock = read.flatMap(({ division, result }) => (result.ok ? [{ division, levels: result.levels }] : []));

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
          <Link className={styles.backLink} href="/stock/history">
            Stock history
          </Link>
        </header>
        {!outlets[0] ? (
          <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
        ) : stock.length < outlets.length ? (
          <Notice tone="bad">Stock could not be loaded. Try again in a moment.</Notice>
        ) : (
          <StockView stock={stock} timeZone={outlets[0].timeZone} />
        )}
      </div>
    </AdminShell>
  );
}
