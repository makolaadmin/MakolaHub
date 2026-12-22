import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { getAppUrl } from "@makola/config";
import type { StaffContext } from "@/lib/auth/staff";
import { getMyApps, getMyWorkspaces } from "@/lib/auth/staff";
import { AppSwitcher } from "@/components/staff/AppSwitcher";
import { AccountMenu } from "./AccountMenu";
import { DIVISION_COOKIE, adminHome, allowedDivisions } from "./admin-nav";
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
  const apps = await getMyApps();
  const storefront = getAppUrl("kitchen");
  const divisions = allowedDivisions(allowed);
  const remembered = (await cookies()).get(DIVISION_COOKIE)?.value ?? null;
  const home = adminHome(allowed, divisions.find((d) => d === remembered) ?? divisions[0] ?? null);
  return (
    <div className={styles.frame}>
      <header className={styles.topBar}>
        <AdminMenuButton />
        <Link className={styles.brand} href={home}>
          <span className={styles.mark} aria-hidden="true">
            M
          </span>
          <span className={styles.brandText}>
            <span className={styles.brandName}>Makola</span>
            <span className={styles.brandCaps}>Admin</span>
          </span>
        </Link>
        <DivisionSwitch divisions={divisions} remembered={remembered} />
        {/* Product search on the dashboard only (owner request, 2026-12-21). */}
        {allowed.includes("admin.kitchen") ? <TopBarSearch /> : null}
        <span className={styles.topEnd}>
          <AppSwitcher apps={apps} current="admin" />
          <AccountMenu
            name={context.session.display_name}
            username={context.session.username}
            storefront={storefront}
          />
        </span>
      </header>
      <AdminRail storefront={storefront} allowed={allowed} divisions={divisions} remembered={remembered} />
      <main className={styles.content} id="main">
        {children}
      </main>
    </div>
  );
}
