import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { ReportsView } from "@/components/admin/reports/ReportsView";
import { resolveRange } from "@/lib/admin/reports";
import { kitchenReportOutlet, loadSalesReport } from "@/lib/admin/reports-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Reports · Makola Admin" };

/**
 * Admin → Finance → Reports (M3.4, FR-M-12, ADR-078): Kitchen sales for a range of local
 * days. The database checks reports.view at the outlet (managers and admins) and
 * computes every figure; the page only picks the range.
 */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/kitchen/reports">) {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const outlet = await kitchenReportOutlet(context.client, instances);
  const range = outlet ? resolveRange(await searchParams, outlet.today) : null;
  const result = outlet && range ? await loadSalesReport(context.client, outlet.id, range.from, range.to) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Reports</h1>
            <p className={styles.productsCount}>Kitchen sales, counted when an order is handed over</p>
          </div>
        </header>
        {result?.ok && range && outlet ? (
          <ReportsView report={result.report} range={range} today={outlet.today} division="kitchen" />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">The report could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Reports are for managers. Ask a manager or an admin if you need these figures.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
