import type { Metadata } from "next";
import { Eye } from "lucide-react";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustomersTable } from "@/components/admin/customers/CustomersTable";
import styles from "@/components/admin/admin.module.css";
import { listPage, listQuery, listType } from "@/lib/admin/customers";
import { listCustomers, staffTimeZone } from "@/lib/admin/customers-server";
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

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Customers</h1>
            <p className={styles.productsCount}>Accounts, guest checkouts and till customers</p>
          </div>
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
            more={list.more}
            timeZone={timeZone}
          />
        ) : (
          <Notice tone="warn">Customers are not available to you.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
