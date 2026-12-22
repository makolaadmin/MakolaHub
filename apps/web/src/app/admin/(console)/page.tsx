import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { ModulePage } from "@/components/staff/ModulePage";
import { getMyWorkspaces, requireStaff } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Dashboard · Makola Admin" };

/**
 * The Admin home (ADR-050): every Admin user has a Dashboard, showing only what
 * they may see. Location-wide figures (whole transactions across divisions)
 * need the admin.dashboard workspace; the rest is scoped to the caller's
 * divisions. Staff without any Admin module go to "Choose an app".
 */
export default async function AdminHome() {
  const context = await requireStaff();
  const available = (await getMyWorkspaces()).filter((i) => i.app === "admin" && i.status === "available");
  if (available.length === 0) redirect("/workspaces");
  const locationWide = available.filter((i) => i.key === "admin.dashboard");
  // One line per division and location the caller works in.
  const divisions = available.filter(
    (i, n, all) =>
      i.division_id && all.findIndex((o) => o.division_id === i.division_id && o.location_id === i.location_id) === n,
  );
  return (
    <AdminShell context={context}>
      <PageHeader title="Dashboard" />
      <ModulePage
        title="Your access"
        instances={locationWide.length > 0 ? locationWide : divisions}
        arrives={
          locationWide.length > 0
            ? "Cross-division reports and whole transactions arrive with the back-office milestones (M2.1, M3.4)."
            : "Today's orders, sales and sold-out dishes for your division arrive with the back-office milestones (M2.1)."
        }
      />
    </AdminShell>
  );
}
