import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { SupplierDetailView } from "@/components/admin/suppliers/SupplierDetailView";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { loadDeliveries } from "@/lib/admin/deliveries-server";
import { stockOutlets } from "@/lib/admin/stock-server";
import { loadSupplier, SUPPLIER_WORKSPACES } from "@/lib/admin/suppliers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Supplier · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One supplier (ADR-110): the database returns what the caller's own outlets received from it. */
export default async function SupplierPage({ params }: PageProps<"/admin/suppliers/[id]">) {
  const { context, instances } = await requireWorkspace(SUPPLIER_WORKSPACES);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [supplier, timeZone, outlets, deliveries] = await Promise.all([
    loadSupplier(context.client, id),
    staffTimeZone(context.client, instances),
    stockOutlets(context.client, instances),
    loadDeliveries(context.client, { supplierId: id, toPay: false, page: 1 }),
  ]);
  if (!supplier.ok && supplier.reason === "forbidden") forbidden();
  if (!supplier.ok && supplier.reason === "not_found") notFound();

  return (
    <AdminShell context={context} canvas>
      {supplier.ok && (deliveries.ok || !outlets.length) ? (
        <SupplierDetailView
          supplier={supplier.value}
          both={outlets.length > 1}
          deliveries={deliveries.ok ? deliveries.value : { rows: [], total: 0 }}
          timeZone={timeZone}
        />
      ) : (
        <Notice tone="bad">This supplier could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
