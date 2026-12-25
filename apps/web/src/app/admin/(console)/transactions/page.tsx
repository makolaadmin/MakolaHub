import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { FinanceCodeGate } from "@/components/admin/finance/FinanceCodeGate";
import styles from "@/components/admin/admin.module.css";
import { TransactionsView } from "@/components/admin/finance/TransactionsView";
import { parseTransactionsQuery, TRANSACTIONS_PER_PAGE, transactionsHref } from "@/lib/admin/finance";
import { loadTransactions } from "@/lib/admin/finance-server";
import { pastEnd } from "@/lib/admin/pages";
import { financeLock } from "@/lib/admin/finance-lock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Transactions · Makola Admin" };

/**
 * Admin → Finance → Transactions (ADR-116): every payment and refund of the chosen days, as
 * one ledger, with its CSV. The admin only: admin.platform opens the page and the database
 * checks finance.manage (with the authenticator code) again.
 */
export default async function TransactionsPage({ searchParams }: PageProps<"/admin/transactions">) {
  const { context } = await requireWorkspace("admin.platform");
  // Finance's own code (ADR-121): nothing is read until it is entered.
  const lock = await financeLock(context.client);
  if (lock.locked) {
    return (
      <AdminShell context={context} canvas>
        <FinanceCodeGate title="Transactions" minutes={lock.minutes} />
      </AdminShell>
    );
  }
  const query = parseTransactionsQuery(await searchParams);
  const result = await loadTransactions(context.client, query);
  const last = result.ok ? pastEnd(query.page, TRANSACTIONS_PER_PAGE, result.value.total) : null;
  if (last) redirect(transactionsHref({ ...query, page: last }));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result.ok ? (
          // A new search keeps the view (and the focus in its box); other filters start it afresh.
          <TransactionsView key={transactionsHref({ ...query, q: "", page: 1 })} data={result.value} query={query} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Transactions</h1>
            <Notice tone={result.reason === "forbidden" ? "warn" : "bad"}>
              {result.reason === "forbidden"
                ? "Finance is for the admin, signed in with the authenticator code."
                : "The transactions could not be loaded. Try again in a moment."}
            </Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
