import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Eye } from "lucide-react";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustomersTable } from "@/components/admin/customers/CustomersTable";
import { ExportCustomersButton } from "@/components/admin/customers/ExportCustomersButton";
import styles from "@/components/admin/admin.module.css";
import { CUSTOMERS_PER_PAGE, listHref, listQuery, listType } from "@/lib/admin/customers";
import { listCustomers, staffTimeZone } from "@/lib/admin/customers-server";
import { listPage, pastEnd } from "@/lib/admin/pages";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Customers · Makola Admin" };

/** Admin → Customers (M3.2, FR-M-10, ADR-072): every customer; order counts are this division's. */
export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const { context, instances } = await requireWorkspace(["admin.kitchen", "admin.store"]);
  const params = await searchParams;
  const query = listQuery(params.q);
  const blocked = params.filter === "blocked";
  const type = listType(params.type);
  const page = listPage(params.page);
  const [list, timeZone] = await Promise.all([
    listCustomers(context.client, query, blocked, page, type),
    staffTimeZone(context.client, instances),
  ]);

  const last = list ? pastEnd(page, CUSTOMERS_PER_PAGE, list.total) : null;
  if (last) redirect(listHref(query, blocked, last, type));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Customers</h1>
            <p className={styles.productsCount}>Accounts, guest checkouts and till customers</p>
          </div>
          {list?.can_manage && list.total > 0 ? (
            <div className={styles.headActions}>
              <ExportCustomersButton query={query} blocked={blocked} type={type} />
            </div>
          ) : null}
          {list && !list.can_manage ? (
            <span className={styles.viewOnly} title="A manager blocks customers and writes notes.">
              <Eye aria-hidden="true" />
              View only
            </span>
          ) : null}
        </header>
        {list ? (
          <CustomersTable
            rows={list.customers}
            query={query}
            blocked={blocked}
            type={type}
            page={page}
            total={list.total}
            timeZone={timeZone}
          />
        ) : (
          <Notice tone="warn">Customers are not available to you.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
