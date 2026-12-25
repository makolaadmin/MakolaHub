import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { FinanceCodeGate } from "@/components/admin/finance/FinanceCodeGate";
import styles from "@/components/admin/admin.module.css";
import { FinanceOverviewView } from "@/components/admin/finance/FinanceOverviewView";
import { loadFinanceOverview } from "@/lib/admin/finance-server";
import { financeLock } from "@/lib/admin/finance-lock-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Finance · Makola Admin" };

/**
 * Admin → Finance → Overview (ADR-117): the money at a glance, each figure from the page it
 * links to. The admin only: admin.platform opens the page and the database checks
 * finance.manage (with the authenticator code) again.
 */
export default async function FinanceOverviewPage() {
  const { context } = await requireWorkspace("admin.platform");
  // Finance's own code (ADR-121): nothing is read until it is entered.
  const lock = await financeLock(context.client);
  if (lock.locked) {
    return (
      <AdminShell context={context} canvas>
        <FinanceCodeGate title="Finance" minutes={lock.minutes} />
      </AdminShell>
    );
  }
  const result = await loadFinanceOverview(context.client);

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {result.ok ? (
          <FinanceOverviewView data={result.value} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Finance</h1>
            <Notice tone={result.reason === "forbidden" ? "warn" : "bad"}>
              {result.reason === "forbidden"
                ? "Finance is for the admin, signed in with the authenticator code."
                : "The overview could not be loaded. Try again in a moment."}
            </Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
