import type { DivisionCode } from "@makola/config";
import { notFound } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { StockActivityView } from "@/components/admin/stock/StockActivityView";
import { divisionOutlet } from "@/lib/admin/reports-server";
import { ACTIVITY_KINDS, kindOfSlug } from "@/lib/admin/stock";
import { loadStockActivity } from "@/lib/admin/stock-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Inventory → Receiving, Adjustments and Stock counts (M3.7, ADR-080): one list of
 * stock changes at the division, by kind, newest first. Changes are made on Stock levels.
 */
export async function StockActivityPage({
  division,
  params,
}: {
  division: DivisionCode;
  params: Promise<{ kind: string }>;
}) {
  const kind = kindOfSlug((await params).kind);
  if (!kind) notFound();
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const outlet = await divisionOutlet(context.client, instances);
  const result = outlet ? await loadStockActivity(context.client, outlet.id, { kind }) : null;
  const title = ACTIVITY_KINDS.find((k) => k.key === kind)!.title;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>{title}</h1>
            <p className={styles.productsCount}>Stock changes at the {DIVISION_WORDS[division].name}, newest first</p>
          </div>
        </header>
        {result?.ok && outlet ? (
          <StockActivityView
            key={kind}
            outletId={outlet.id}
            kind={kind}
            rows={result.rows}
            more={result.more}
            timeZone={outlet.timeZone}
          />
        ) : result && !result.ok && result.reason === "failed" ? (
          <Notice tone="bad">Stock changes could not be loaded. Try again in a moment.</Notice>
        ) : (
          <Notice tone="warn">Stock is for managers. Ask a manager or the admin if you need it.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
