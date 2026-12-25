import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { ReportsView } from "@/components/admin/reports/ReportsView";
import { showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { periodOf } from "@/lib/admin/report-periods";
import { resolveRange } from "@/lib/admin/reports";
import { divisionOutlets, loadSalesReport } from "@/lib/admin/reports-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Reports · Makola Admin" };

/**
 * Admin → Finance → Reports (M3.4, FR-M-12, ADR-078): sales for a range of local days, the
 * Kitchen and the Store added together or one of them (ADR-093). The database checks
 * reports.view at each outlet (managers and admins) and computes every figure; the page only
 * picks the range, the bar opened in the chart (ADR-120) and the division.
 */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const params = await searchParams;
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const outlets = await divisionOutlets(context.client, instances, "reports.view");
  const divisions = outlets.map((o) => o.division);
  const show = showOf(params.show, divisions);
  const chosen = outlets.filter((o) => show === "all" || o.division === show).map((o) => o.id);
  const today = outlets[0]?.today;
  const range = today ? resolveRange(params, today) : null;
  const period = range ? periodOf(params.open, range) : null;
  const result = period ? await loadSalesReport(context.client, chosen, period.from, period.to) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result?.ok && range && period && today ? (
          // The view draws the title, with Export CSV beside it.
          <ReportsView
            report={result.report}
            range={range}
            period={period}
            today={today}
            divisions={divisions}
            show={show}
          />
        ) : (
          <>
            <header className={styles.productsHead}>
              <h1 className={styles.productsTitle}>Reports</h1>
            </header>
            {result && !result.ok && result.reason === "failed" ? (
              <Notice tone="bad">The report could not be loaded. Try again in a moment.</Notice>
            ) : (
              <Notice tone="warn">
                Reports are for managers. Ask a manager or an admin if you need these figures.
              </Notice>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
