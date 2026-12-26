import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { PayRunView } from "@/components/admin/suppliers/PayRunView";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { ADMIN_DIVISION_KEYS } from "@/lib/admin/division-server";
import { PAY_RUN_TABS, type PayRunTab } from "@/lib/admin/pay-run";
import { loadPayRun } from "@/lib/admin/pay-run-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Pay run · Makola Admin" };

/**
 * Admin → Inventory → Pay run (ADR-134): what is owed, the invoices that never came, and the
 * checks waiting for their supplier. The database decides who sees what, and the money.
 */
export default async function PayRunPage({ searchParams }: PageProps<"/admin/pay-run">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const [run, timeZone] = await Promise.all([loadPayRun(context.client), staffTimeZone(context.client, instances)]);
  if (!run.ok && run.reason === "forbidden") forbidden();
  const { tab } = await searchParams;
  const asked = PAY_RUN_TABS.find((t) => t === tab);
  const first: PayRunTab = asked ?? (run.ok && run.value.canPay ? "pay" : "missing");

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {run.ok ? (
          <PayRunView run={run.value} timeZone={timeZone} tab={first} />
        ) : (
          <Notice tone="bad">The pay run could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
