import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { ModulePage } from "@/components/staff/ModulePage";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Settings · Makola Admin" };

/** Admin module admin.platform (ADR-050, SECURITY §12.2): the 403 page for anyone not authorized. */
export default async function Page() {
  const { context, instances } = await requireWorkspace("admin.platform");
  return (
    <AdminShell context={context}>
      <PageHeader title="Settings" />
      <ModulePage
        title="Your access"
        instances={instances}
        arrives="Divisions, locations and platform settings arrive with the back-office milestones. Sales tax is under Location → Business."
      />
    </AdminShell>
  );
}
