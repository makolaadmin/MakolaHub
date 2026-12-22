import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { ModulePage } from "@/components/staff/ModulePage";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Store · Makola Admin" };

/** Admin module admin.store (ADR-050, SECURITY §12.2): the 403 page for anyone not authorized. */
export default async function Page() {
  const { context, instances } = await requireWorkspace("admin.store");
  return (
    <AdminShell context={context}>
      <PageHeader title="Store" />
      <ModulePage title="Your access" instances={instances} arrives="Store management arrives in Phase 5." />
    </AdminShell>
  );
}
