import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { FinanceCodeGate } from "@/components/admin/finance/FinanceCodeGate";
import styles from "@/components/admin/admin.module.css";
import { PayoutsView } from "@/components/admin/finance/PayoutsView";
import { PAYOUTS_PER_PAGE, parsePayoutsQuery, payoutsHref } from "@/lib/admin/finance";
import { loadPayouts } from "@/lib/admin/finance-server";
import { pastEnd } from "@/lib/admin/pages";
import { financeLock } from "@/lib/admin/finance-lock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Payouts · Makola Admin" };

/**
 * Admin → Finance → Payouts (ADR-113): the money that reaches the bank, set against what the
 * till took. The admin only: admin.platform opens the page and the database checks
 * finance.manage (with the authenticator code) again.
 */
export default async function PayoutsPage({ searchParams }: PageProps<"/admin/payouts">) {
  const { context } = await requireWorkspace("admin.platform");
  // Finance's own code (ADR-121): nothing is read until it is entered.
  const lock = await financeLock(context.client);
  if (lock.locked) {
    return (
      <AdminShell context={context} canvas>
        <FinanceCodeGate title="Payouts" minutes={lock.minutes} />
      </AdminShell>
    );
  }
  const query = parsePayoutsQuery(await searchParams);
  const result = await loadPayouts(context.client, query);
  const last = result.ok ? pastEnd(query.page, PAYOUTS_PER_PAGE, result.value.total) : null;
  if (last) redirect(payoutsHref({ ...query, page: last }));

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result.ok ? (
          <PayoutsView key={payoutsHref(query)} payouts={result.value} query={query} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Payouts</h1>
            <Notice tone={result.reason === "forbidden" ? "warn" : "bad"}>
              {result.reason === "forbidden"
                ? "Finance is for the admin, signed in with the authenticator code."
                : "The payouts could not be loaded. Try again in a moment."}
            </Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
