import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { OrdersView } from "@/components/admin/purchasing/OrdersView";
import { showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS, divisionsWith } from "@/lib/admin/division-server";
import { localToday } from "@/lib/admin/order-dates";
import { listPage, pastEnd } from "@/lib/admin/pages";
import { orderFilter, ORDERS_PER_PAGE, ordersHref, type OrderQuery } from "@/lib/admin/purchase-orders";
import { loadOrders } from "@/lib/admin/purchase-orders-server";
import { loadStockLevels, stockOutlets } from "@/lib/admin/stock-server";
import { supplierChoices } from "@/lib/admin/suppliers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Purchase orders · Makola Admin" };

/**
 * Admin → Inventory → Purchase orders (ADR-115). The database checks inventory.view to see
 * them, and inventory.order (with the authenticator code) to write them and see their costs.
 */
export default async function PurchaseOrdersPage({ searchParams }: PageProps<"/admin/purchase-orders">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const params = await searchParams;
  const [outlets, orderFor] = await Promise.all([
    stockOutlets(context.client, instances),
    divisionsWith(instances, "inventory.order"),
  ]);
  const divisions = outlets.map((o) => o.division);
  const query: OrderQuery = {
    q: typeof params.q === "string" ? params.q.trim().slice(0, 80) : "",
    status: orderFilter(params.status),
    show: showOf(params.show, divisions),
    page: listPage(params.page),
  };
  const mine = outlets.filter((o) => orderFor.includes(o.division));
  const [list, read, suppliers] = await Promise.all([
    outlets.length ? loadOrders(context.client, query) : null,
    Promise.all(mine.map(async (o) => ({ ...o, result: await loadStockLevels(context.client, o.id) }))),
    mine.length ? supplierChoices(context.client) : [],
  ]);
  const last = list ? pastEnd(query.page, ORDERS_PER_PAGE, list.total) : null;
  if (last) redirect(ordersHref({ ...query, page: last }));
  const stock = read.flatMap(({ division, result }) => (result.ok ? [{ division, levels: result.levels }] : []));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {list && outlets[0] ? (
          <OrdersView
            list={list}
            query={query}
            divisions={divisions}
            stock={stock}
            suppliers={suppliers}
            timeZone={outlets[0].timeZone}
            today={localToday(outlets[0].timeZone)}
          />
        ) : (
          <>
            <header className={styles.productsHead}>
              <h1 className={styles.productsTitle}>Purchase orders</h1>
            </header>
            {outlets[0] ? (
              <Notice tone="bad">Purchase orders could not be loaded. Try again in a moment.</Notice>
            ) : (
              <Notice tone="warn">
                Purchase orders are for managers. Ask a manager or the admin if you need them.
              </Notice>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
