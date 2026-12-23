import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { getAppUrl } from "@makola/config";
import type { StaffContext } from "@/lib/auth/staff";
import { getMyApps, getMyPermissions, getMyWorkspaces } from "@/lib/auth/staff";
import { AppSwitcher } from "@/components/staff/AppSwitcher";
import { AccountMenu } from "./AccountMenu";
import { AdminBrand } from "./AdminBrand";
import { DIVISION_COOKIE, allowedDivisions } from "./admin-nav";
import { AdminMenuButton, AdminRail } from "./AdminRail";
import { DivisionSwitch } from "./DivisionSwitch";
import { TopBarSearch } from "./TopBarSearch";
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
  const [apps, permissions] = await Promise.all([getMyApps(), getMyPermissions()]);
  const storefronts = { kitchen: getAppUrl("kitchen"), store: getAppUrl("store") };
  const divisions = allowedDivisions(allowed);
  const remembered = (await cookies()).get(DIVISION_COOKIE)?.value ?? null;
  return (
    <div className={styles.frame}>
      <header className={styles.topBar}>
        <AdminMenuButton />
        <AdminBrand allowed={allowed} divisions={divisions} remembered={remembered} permissions={permissions} />
        <DivisionSwitch divisions={divisions} remembered={remembered} />
        {/* Product search on the dashboard only (owner request, 2026-12-21). */}
        <TopBarSearch divisions={divisions} remembered={remembered} permissions={permissions} />
        <span className={styles.topEnd}>
          <AppSwitcher apps={apps} current="admin" />
          <AccountMenu
            name={context.session.display_name}
            username={context.session.username}
            storefronts={storefronts}
            divisions={divisions}
            remembered={remembered}
          />
        </span>
      </header>
      <AdminRail
        storefronts={storefronts}
        allowed={allowed}
        divisions={divisions}
        remembered={remembered}
        permissions={permissions}
      />
      <main className={styles.content} id="main">
        {children}
      </main>
    </div>
  );
}
