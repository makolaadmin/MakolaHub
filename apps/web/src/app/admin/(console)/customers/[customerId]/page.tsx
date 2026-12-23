import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { PageHeader } from "@/components/admin/PageHeader";
import { CustomerDetailView } from "@/components/admin/customers/CustomerDetailView";
import { CustomerPoints } from "@/components/admin/customers/CustomerPoints";
import { loadCustomerRewards } from "@/lib/admin/promotions-server";
import { customerName } from "@/lib/admin/customers";
import { getCustomer, staffTimeZone } from "@/lib/admin/customers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Customer · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One customer (M3.2, FR-M-10): the database returns their orders at the caller's outlets only. */
export default async function CustomerPage({ params }: PageProps<"/admin/customers/[customerId]">) {
  const { context, instances } = await requireWorkspace(["admin.kitchen", "admin.store"]);
  const { customerId } = await params;
  if (!UUID.test(customerId)) notFound();
  const [customer, timeZone, rewards] = await Promise.all([
    getCustomer(context.client, customerId),
    staffTimeZone(context.client, instances),
    loadCustomerRewards(context.client, customerId),
  ]);
  if (!customer) notFound();
  // A guest record that joined an account (FR-C-43) opens as that account.
  if ("mergedInto" in customer) redirect(`/customers/${customer.mergedInto}`);

  // Points are the Kitchen's own; the Store has no rewards yet.
  const kitchen = instances.some((i) => i.key === "admin.kitchen");

  return (
    <AdminShell context={context} canvas>
      <div className={adminStyles.editorPage}>
        <PageHeader
          sticky
          title={customerName(customer)}
          actions={
            <>
              {customer.blocked_at ? <Badge tone="bad">Blocked online</Badge> : null}
              <Link className={adminStyles.backLink} href="/customers">
                All customers
              </Link>
            </>
          }
        />
        <CustomerDetailView
          customer={customer}
          timeZone={timeZone}
          points={
            rewards && kitchen ? (
              <CustomerPoints customerId={customer.id} rewards={rewards} timeZone={timeZone} />
            ) : null
          }
        />
      </div>
    </AdminShell>
  );
}
