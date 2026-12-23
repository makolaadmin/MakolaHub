import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { ReportsView } from "@/components/admin/reports/ReportsView";
import { resolveRange } from "@/lib/admin/reports";
import { divisionOutlet, loadSalesReport } from "@/lib/admin/reports-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Finance → Reports (M3.4, FR-M-12, ADR-078): a division's sales for a range of local
 * days. The database checks reports.view at the outlet (managers and admins) and
 * computes every figure; the page only picks the range.
 */
export async function ReportsPage({
  division,
  searchParams,
}: {
  division: DivisionCode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const outlet = await divisionOutlet(context.client, instances);
  const range = outlet ? resolveRange(await searchParams, outlet.today) : null;
  const result = outlet && range ? await loadSalesReport(context.client, outlet.id, range.from, range.to) : null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Reports</h1>
            <p className={styles.productsCount}>
              {DIVISION_WORDS[division].name} sales, counted when an order is handed over
            </p>
          </div>
        </header>
        {result?.ok && range && outlet ? (
          <ReportsView report={result.report} range={range} today={outlet.today} division={division} />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">The report could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Reports are for managers. Ask a manager or an admin if you need these figures.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
