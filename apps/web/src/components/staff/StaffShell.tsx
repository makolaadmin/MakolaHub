import type { ReactNode } from "react";
import { Button } from "@makola/ui";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { currentStaffApp, getMyApps, type StaffContext } from "@/lib/auth/staff";
import { AppSwitcher } from "./AppSwitcher";
import styles from "./staff.module.css";

/** The signed-in frame of the POS and the staff account pages: app switcher, employee, one sign-out for the family. */
export async function StaffShell({
  appLabel,
  current,
  context,
  children,
}: {
  appLabel: string;
  current: string;
  context: StaffContext;
  children: ReactNode;
}) {
  const [apps, app] = await Promise.all([getMyApps(), currentStaffApp()]);
  return (
    <div className={styles.shell}>
      <header className={styles.bar}>
        <p className={styles.barTitle}>{appLabel}</p>
        <span className={styles.barCurrent}>{current}</span>
        <span className={styles.barSpacer} />
        <AppSwitcher apps={apps} current={app} />
        <span className={styles.barUser}>
          Signed in as <strong>{context.session.display_name}</strong>
        </span>
        <form action={signOutStaff}>
          <Button type="submit" size="sm">
            Sign out
          </Button>
        </form>
      </header>
      <main className={styles.main} id="main">
        {children}
      </main>
    </div>
  );
}
