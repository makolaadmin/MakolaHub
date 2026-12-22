import type { Metadata } from "next";
import { readSupabasePublicEnv } from "@makola/database";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { LiveOrders } from "@/components/admin/orders/LiveOrders";
import { OrdersBoard } from "@/components/admin/orders/OrdersBoard";
import { PaymentsAttention } from "@/components/admin/orders/PaymentsAttention";
import { getPaymentsAttention, kitchenOutletIds, listKitchenOrders } from "@/lib/admin/orders";
import { localToday, startOfLocalDay } from "@/lib/admin/order-dates";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Orders · Makola Admin" };

const OPEN = new Set(["held", "pending", "accepted", "preparing", "ready", "out_for_delivery"]);

/** Kitchen orders for one day (M2.5, FR-S-01…03); today also lists every open order. */
export default async function KitchenOrdersPage({ searchParams }: PageProps<"/admin/kitchen/orders">) {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]!.division_id!;
  const locationIds = [...new Set(instances.map((i) => i.location_id).filter((id): id is string => Boolean(id)))];

  const { data: locations } = await context.client
    .schema("public")
    .from("locations")
    .select("id, timezone")
    .in("id", locationIds.length ? locationIds : ["00000000-0000-0000-0000-000000000000"]);
  const timeZone = locations?.[0]?.timezone ?? "UTC";
  const today = localToday(timeZone);

  const raw = (await searchParams).date;
  const date = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const start = startOfLocalDay(date, timeZone);
  const end = new Date(start.getTime() + 26 * 3_600_000);
  const endOfDay = startOfLocalDay(localToday(timeZone, end), timeZone);

  const [all, outlets, access] = await Promise.all([
    listKitchenOrders(context.client, start),
    kitchenOutletIds(context.client, divisionId, locationIds),
    context.client.rpc("my_access"),
  ]);
  // Hiding a ticket from the kitchen screens (ADR-063, was Kitchen displays → Queue):
  // only for staff with devices.manage at the location, or displays.manage at its
  // Kitchen outlet (ADR-064); the database checks it again.
  const permissionsAt = ((
    access.data as {
      outlets?: { location_id: string; division_location_id: string | null; permissions: string[] }[];
    } | null
  )?.outlets ?? []) as { location_id: string; division_location_id: string | null; permissions: string[] }[];
  const hideAt = locationIds.filter((id) =>
    permissionsAt.some(
      (o) =>
        o.location_id === id &&
        (o.permissions.includes("devices.manage") ||
          (o.permissions.includes("displays.manage") && outlets.includes(o.division_location_id ?? ""))),
    ),
  );
  // Stuck refunds, open chargebacks and a stopped payments job (ADR-074).
  const attention = (await Promise.all(outlets.map((id) => getPaymentsAttention(context.client, id)))).filter(
    (a): a is NonNullable<typeof a> => a !== null,
  );
  const queues = await Promise.all(hideAt.map((id) => context.client.rpc("kitchen_queue", { p_location_id: id })));
  const screens: Record<string, { hideable: boolean; hidden: boolean }> = {};
  for (const queue of queues) {
    const orders = (queue.data as { orders?: { id: string; hideable: boolean; hidden_at: string | null }[] } | null)
      ?.orders;
    for (const o of orders ?? []) screens[o.id] = { hideable: o.hideable, hidden: o.hidden_at !== null };
  }
  const rows = all.filter((row) => {
    const placed = new Date(row.placed_at);
    if (placed >= start && placed < endOfDay) return true;
    return date === today && OPEN.has(row.status);
  });

  const { url, publishableKey } = readSupabasePublicEnv();
  return (
    <AdminShell context={context} canvas>
      {/* The products page's frame (owner request, 2026-12-21): the same 1280px
          width, header line and card. */}
      <div className={adminStyles.productsPage}>
        <header className={adminStyles.productsHead}>
          <h1 className={adminStyles.productsTitle}>Orders</h1>
          <LiveOrders config={{ url, publishableKey, topics: outlets.map((id) => `outlet:${id}`) }} />
        </header>
        <PaymentsAttention attention={attention} />
        <div>
          <OrdersBoard rows={rows} timeZone={timeZone} date={date} today={today} screens={screens} />
        </div>
      </div>
    </AdminShell>
  );
}
