import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSupabasePublicEnv } from "@makola/database";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { DashboardView } from "@/components/admin/dashboard/DashboardView";
import { ModulePage } from "@/components/staff/ModulePage";
import { loadDashboard } from "@/lib/admin/dashboard-server";
import { getMyWorkspaces, requireStaff } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Dashboard · Makola Admin" };

/**
 * The Admin home (ADR-050, ADR-125): every Admin user has a Dashboard, showing only what
 * they may see. Each part is read through the same database function as the page it opens,
 * with the person's own session, so the database decides; a part it refuses is left out.
 * Someone whose access shows nothing here gets the list of what they may open. Staff
 * without any Admin module go to "Choose an app".
 */
export default async function AdminHome() {
  const context = await requireStaff();
  const available = (await getMyWorkspaces()).filter((i) => i.app === "admin" && i.status === "available");
  if (available.length === 0) redirect("/workspaces");
  // Read once on the server: "late" and the greeting are judged against it.
  const now = new Date();
  const data = await loadDashboard(context, available, now);
  const empty = !data.sales && !data.orders && !data.watching && data.outlets.length === 0;

  if (empty) {
    // One line per division and location the caller works in.
    const divisions = available.filter(
      (i, n, all) =>
        i.division_id && all.findIndex((o) => o.division_id === i.division_id && o.location_id === i.location_id) === n,
    );
    return (
      <AdminShell context={context} canvas>
        <div className={adminStyles.productsPage}>
          <h1 className={adminStyles.productsTitle}>Dashboard</h1>
          <ModulePage title="Your access" instances={divisions.length > 0 ? divisions : available} />
        </div>
      </AdminShell>
    );
  }

  const { url, publishableKey } = readSupabasePublicEnv();
  return (
    <AdminShell context={context} canvas>
      <div className={adminStyles.productsPage}>
        <DashboardView
          data={data}
          now={now.getTime()}
          live={data.topics.length ? { url, publishableKey, topics: data.topics } : null}
        />
      </div>
    </AdminShell>
  );
}
