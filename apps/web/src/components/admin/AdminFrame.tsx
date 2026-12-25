import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getAppUrl, readDeployment } from "@makola/config";
import { readSupabasePublicEnv } from "@makola/database";
import type { StaffContext } from "@/lib/auth/staff";
import { adminColor } from "@/lib/admin/color";
import { getMyApps, getMyPermissions, getMyWorkspaces } from "@/lib/auth/staff";
import { AppSwitcher } from "@/components/staff/AppSwitcher";
import { SiteSyncLight } from "@/components/staff/SiteSyncLight";
import { AccountMenu } from "./AccountMenu";
import { AdminBrand } from "./AdminBrand";
import { DIVISION_COOKIE, allowedDivisions } from "./admin-nav";
import { AdminMenuButton, AdminRail } from "./AdminRail";
import { NotificationsBell } from "./NotificationsBell";
import styles from "./admin.module.css";

/**
 * The Makola Admin frame (UI_UX §4.2, ADR-043, ADR-050): top bar, module sidebar
 * and fluid content. Drawn once by each section's layout (ADR-071, owner request
 * 2026-12-21), so moving between pages changes only the content: the sidebar keeps
 * its open groups and scroll. Navigation is a convenience only; every page calls
 * requireWorkspace and the database checks every row.
 */
export async function AdminFrame({ context, children }: { context: StaffContext; children: ReactNode }) {
  const allowed = (await getMyWorkspaces())
    .filter((w) => w.app === "admin" && w.status === "available")
    .map((w) => w.key);
  const [apps, permissions, settings] = await Promise.all([
    getMyApps(),
    getMyPermissions(),
    context.client.schema("public").from("platform_settings").select("admin_color").maybeSingle(),
  ]);
  const supabase = readSupabasePublicEnv();
  const storefronts = { kitchen: getAppUrl("kitchen"), store: getAppUrl("store") };
  const divisions = allowedDivisions(allowed);
  const remembered = (await cookies()).get(DIVISION_COOKIE)?.value ?? null;
  return (
    // The color the admin chose (ADR-118). The theme is set again here, so everything made from it follows.
    <div className={`theme-admin ${styles.frame}`} data-admin-color={adminColor(settings.data?.admin_color)}>
      <header className={styles.topBar}>
        <AdminMenuButton />
        <AdminBrand allowed={allowed} divisions={divisions} remembered={remembered} permissions={permissions} />
        {/* No product search in the bar: the Dashboard had the only one, removed by the owner (2026-12-24, ADR-125). Products has its own. */}
        <span className={styles.topEnd}>
          {/* On a shop server only (ADR-133). */}
          {readDeployment() === "site" ? <SiteSyncLight /> : null}
          <AppSwitcher apps={apps} current="admin" />
          <NotificationsBell realtime={{ url: supabase.url, publishableKey: supabase.publishableKey }} />
          <AccountMenu
            name={context.session.display_name}
            username={context.session.username}
            storefronts={storefronts}
            divisions={divisions}
          />
        </span>
      </header>
      <AdminRail allowed={allowed} divisions={divisions} remembered={remembered} permissions={permissions} />
      <main className={styles.content} id="main">
        {children}
      </main>
    </div>
  );
}
