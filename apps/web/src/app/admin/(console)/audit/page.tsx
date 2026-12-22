import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { AuditView } from "@/components/admin/audit/AuditView";
import { auditFilters } from "@/lib/admin/audit";
import { loadAuditLog } from "@/lib/admin/audit-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Audit log · Makola Admin" };

/**
 * Admin → Administration → Audit log (M3.7, FR-M-14, ADR-080): who changed what, newest
 * first. The admin only: admin.platform opens the page (with the authenticator code) and
 * the database checks audit.view again.
 */
export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const { context } = await requireWorkspace("admin.platform");
  const filters = auditFilters(await searchParams);
  const result = await loadAuditLog(context.client, filters);

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Audit log</h1>
            <p className={styles.productsCount}>Who changed what, newest first</p>
          </div>
        </header>
        {result.ok ? (
          <AuditView key={JSON.stringify(filters)} log={result.log} filters={filters} />
        ) : result.reason === "forbidden" ? (
          <Notice tone="warn">The audit log is for the admin, signed in with the authenticator code.</Notice>
        ) : (
          <Notice tone="bad">The audit log could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
