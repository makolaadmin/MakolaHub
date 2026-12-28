import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readSupabasePublicEnv } from "@makola/database";
import { AdminShell } from "@/components/admin/AdminShell";
import Link from "next/link";
import adminStyles from "@/components/admin/admin.module.css";
import { PageHeader } from "@/components/admin/PageHeader";
import { LiveOrders } from "@/components/admin/orders/LiveOrders";
import { OrderDetailView } from "@/components/admin/orders/OrderDetailView";
import { getOrderPayments, getOrderRequests, getOutletOrder } from "@/lib/admin/orders";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Order · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One division's part of an order (M2.5, M5.1, ADR-093): the database returns it only to staff of its outlet. */
export default async function OrderPage({ params }: PageProps<"/admin/orders/[groupId]">) {
  const { context } = await requireWorkspace(["admin.kitchen", "admin.store"], { permission: "orders.view" });
  const { groupId } = await params;
  if (!UUID.test(groupId)) notFound();
  const order = await getOutletOrder(context.client, groupId);
  if (!order) notFound();

  // Pickup times staff may choose: the division's opening hours, 14 days ahead (as the database allows).
  const { data: times } = await context.client.rpc("pickup_times", { p_division: order.division_code, p_days: 14 });
  const pickupSlots = (((times as { slots?: string[] } | null)?.slots ?? []) as string[]).map((s) =>
    new Date(s).toISOString(),
  );
  const [payments, requests] = await Promise.all([
    getOrderPayments(context.client, order.order_id),
    getOrderRequests(context.client, order.order_id),
  ]);
  const { url, publishableKey } = readSupabasePublicEnv();
  return (
    <AdminShell context={context} canvas>
      {/* The product editor's frame (owner request, 2026-12-21): grey canvas, 1280px
          wide, a sticky header, white cards with a side column. */}
      <div className={adminStyles.editorPage}>
        <PageHeader
          sticky
          title={`Order ${order.label}`}
          actions={
            <>
              <LiveOrders config={{ url, publishableKey, topics: [`outlet:${order.division_location_id}`] }} />
              <Link className={adminStyles.backLink} href="/orders">
                All orders
              </Link>
            </>
          }
        >
          <p className={adminStyles.productsCount}>{DIVISION_WORDS[order.division_code].name}</p>
        </PageHeader>
        <OrderDetailView order={order} payments={payments} requests={requests} pickupSlots={pickupSlots} />
      </div>
    </AdminShell>
  );
}
