import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { FinanceCodeGate } from "@/components/admin/finance/FinanceCodeGate";
import styles from "@/components/admin/admin.module.css";
import { RefundsView } from "@/components/admin/finance/RefundsView";
import { parseRefundsQuery, REFUNDS_PER_PAGE, refundsHref } from "@/lib/admin/finance";
import { loadRefunds } from "@/lib/admin/finance-server";
import { pastEnd } from "@/lib/admin/pages";
import { financeLock } from "@/lib/admin/finance-lock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Refunds · Makola Admin" };

/**
 * Admin → Finance → Refunds (ADR-114): every refund, online and at the counter, and the
 * counter refunds the admin records. The admin only: admin.platform opens the page and the
 * database checks finance.manage (with the authenticator code) again.
 */
export default async function RefundsPage({ searchParams }: PageProps<"/admin/refunds">) {
  const { context } = await requireWorkspace("admin.platform");
  // Finance's own code (ADR-121): nothing is read until it is entered.
  const lock = await financeLock(context.client);
  if (lock.locked) {
    return (
      <AdminShell context={context} canvas>
        <FinanceCodeGate title="Refunds" minutes={lock.minutes} />
      </AdminShell>
    );
  }
  const query = parseRefundsQuery(await searchParams);
  const result = await loadRefunds(context.client, query);
  const last = result.ok ? pastEnd(query.page, REFUNDS_PER_PAGE, result.value.total) : null;
  if (last) redirect(refundsHref({ ...query, page: last }));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result.ok ? (
          <RefundsView key={refundsHref(query)} refunds={result.value} query={query} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Refunds</h1>
            <Notice tone={result.reason === "forbidden" ? "warn" : "bad"}>
              {result.reason === "forbidden"
                ? "Finance is for the admin, signed in with the authenticator code."
                : "The refunds could not be loaded. Try again in a moment."}
            </Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
