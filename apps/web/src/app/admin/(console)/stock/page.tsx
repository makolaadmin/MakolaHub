import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockView } from "@/components/admin/stock/StockView";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { loadExpectedOrders } from "@/lib/admin/purchase-orders-server";
import { loadStockCounts, loadStockLevels, stockOutlets } from "@/lib/admin/stock-server";
import { NO_COUNTS } from "@/lib/admin/stock-counts";
import { supplierChoices } from "@/lib/admin/suppliers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Stock · Makola Admin" };

/**
 * Admin → Inventory → Stock (M3.7, FR-M-15, ADR-080): the items that track stock, the
 * Kitchen's and the Store's in one list (ADR-093), with the history and Receive items
 * (ADR-112). The database checks inventory.view to see
 * them, inventory.receive to receive and inventory.adjust (with the authenticator code) to
 * adjust and count, at each outlet. Counts made on the stock tablet are checked here (ADR-156).
 */
export default async function StockPage() {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const outlets = await stockOutlets(context.client, instances);
  const [read, suppliers, counts] = await Promise.all([
    Promise.all(outlets.map(async (o) => ({ ...o, result: await loadStockLevels(context.client, o.id) }))),
    outlets.length ? supplierChoices(context.client) : [],
    outlets.length ? loadStockCounts(context.client) : NO_COUNTS,
  ]);
  // For whoever takes deliveries in: what was ordered and is still to come.
  const orders = (
    await Promise.all(
      read.flatMap((o) => (o.result.ok && o.result.levels.canReceive ? [loadExpectedOrders(context.client, o)] : [])),
    )
  ).flat();
  const stock = read.flatMap(({ division, result }) => (result.ok ? [{ division, levels: result.levels }] : []));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {!outlets[0] || stock.length < outlets.length ? (
          <>
            <header className={styles.productsHead}>
              <h1 className={styles.productsTitle}>Stock</h1>
            </header>
            {outlets[0] ? (
              <Notice tone="bad">Stock could not be loaded. Try again in a moment.</Notice>
            ) : (
              <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
            )}
          </>
        ) : (
          <StockView
            stock={stock}
            suppliers={suppliers}
            orders={orders}
            counts={counts}
            timeZone={outlets[0].timeZone}
          />
        )}
      </div>
    </AdminShell>
  );
}
