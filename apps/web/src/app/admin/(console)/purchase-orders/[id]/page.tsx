import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { OrderView } from "@/components/admin/purchasing/OrderView";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { localToday } from "@/lib/admin/order-dates";
import { loadExpectedOrders, loadOrder } from "@/lib/admin/purchase-orders-server";
import { loadStockLevels } from "@/lib/admin/stock-server";
import { supplierChoices } from "@/lib/admin/suppliers-server";
import { requireWorkspace } from "@/lib/auth/staff";
import { getShop } from "@/lib/shop/shop-server";

export const metadata: Metadata = { title: "Purchase order · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One purchase order (ADR-115): the database returns it to those who see its outlet's stock. */
export default async function PurchaseOrderPage({ params }: PageProps<"/admin/purchase-orders/[id]">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [found, timeZone, shop] = await Promise.all([
    loadOrder(context.client, id),
    staffTimeZone(context.client, instances),
    getShop(),
  ]);
  if (!found.ok && found.missing) notFound();
  const order = found.ok ? found.value : null;
  const waiting = order?.status === "ordered" || order?.status === "part";
  const changes = order?.canOrder && (order.status === "draft" || order.status === "ordered");
  const receives = order?.canReceive && waiting;
  const [levels, expected, suppliers] = order
    ? await Promise.all([
        changes || receives ? loadStockLevels(context.client, order.outletId) : null,
        receives ? loadExpectedOrders(context.client, { id: order.outletId, division: order.division }) : [],
        changes || receives ? supplierChoices(context.client) : [],
      ])
    : [null, [], []];

  return (
    <AdminShell context={context} canvas>
      {order ? (
        <OrderView
          order={order}
          expected={expected}
          levels={levels?.ok ? levels.levels : null}
          suppliers={suppliers}
          sender={{
            name: `Makola ${DIVISION_WORDS[order.division].name}`,
            address: shop.addressLines.join(", "),
            phone: shop.phone?.display ?? null,
          }}
          timeZone={timeZone}
          today={localToday(timeZone)}
        />
      ) : (
        <Notice tone="bad">This order could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
