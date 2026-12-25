import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { SuppliersView } from "@/components/admin/suppliers/SuppliersView";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { loadSuppliers, SUPPLIER_WORKSPACES } from "@/lib/admin/suppliers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Suppliers · Makola Admin" };

/** Admin → Inventory → Suppliers (ADR-110). The database decides who sees and changes them. */
export default async function SuppliersPage() {
  const { context, instances } = await requireWorkspace(SUPPLIER_WORKSPACES);
  const [list, timeZone] = await Promise.all([loadSuppliers(context.client), staffTimeZone(context.client, instances)]);
  if (!list.ok && list.reason === "forbidden") forbidden();

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {list.ok ? (
          <SuppliersView list={list.value} timeZone={timeZone} />
        ) : (
          <Notice tone="bad">Suppliers could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
