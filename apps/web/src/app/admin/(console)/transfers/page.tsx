import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { TransfersView } from "@/components/admin/transfers/TransfersView";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { listPage, pastEnd } from "@/lib/admin/pages";
import { loadStockLevels, stockOutlets } from "@/lib/admin/stock-server";
import { transferFrom, TRANSFERS_PER_PAGE, transfersHref, type TransferQuery } from "@/lib/admin/transfers";
import { loadTransfers } from "@/lib/admin/transfers-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Transfers · Makola Admin" };

/**
 * Admin → Inventory → Transfers (ADR-119). The database checks inventory.view to see them, and
 * inventory.adjust (with the authenticator code) where the stock leaves, to write and undo them.
 */
export default async function TransfersPage({ searchParams }: PageProps<"/admin/transfers">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const params = await searchParams;
  const outlets = await stockOutlets(context.client, instances);
  const query: TransferQuery = {
    q: typeof params.q === "string" ? params.q.trim().slice(0, 80) : "",
    from: transferFrom(params.from),
    page: listPage(params.page),
  };
  const list = outlets.length ? await loadTransfers(context.client, query) : null;
  const last = list ? pastEnd(query.page, TRANSFERS_PER_PAGE, list.total) : null;
  if (last) redirect(transfersHref({ ...query, page: last }));
  // What may be moved, for the form.
  const sources = [...new Set(list?.routes.map((r) => r.fromOutletId))];
  const stock = (await Promise.all(sources.map((id) => loadStockLevels(context.client, id)))).flatMap((r) =>
    r.ok ? [r.levels] : [],
  );

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {list && outlets[0] ? (
          <TransfersView list={list} query={query} stock={stock} timeZone={outlets[0].timeZone} />
        ) : (
          <>
            <header className={styles.productsHead}>
              <h1 className={styles.productsTitle}>Transfers</h1>
            </header>
            {outlets[0] ? (
              <Notice tone="bad">Transfers could not be loaded. Try again in a moment.</Notice>
            ) : (
              <Notice tone="warn">Transfers are for managers. Ask a manager or the admin if you need them.</Notice>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
