import { Button } from "@makola/ui";
import { currentStaffApp, getStaffContext } from "@/lib/auth/staff";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { StaffCard } from "./StaffCard";
import styles from "./staff.module.css";

/**
 * The 403 page of the staff hosts: the workspace exists, the caller may not open it.
 * It names who is signed in (each staff host has its own sign-in) and lets them change.
 */
export async function StaffForbidden() {
  const [app, context] = await Promise.all([currentStaffApp(), getStaffContext()]);
  return (
    <main className={styles.centered}>
      <StaffCard
        appLabel={app === "pos" ? "Makola POS" : "Makola Admin"}
        title="You do not have access to this workspace"
        lead={context ? `Signed in as ${context.session.display_name} (${context.session.username})` : null}
        foot={<a href="/workspaces">Choose an app</a>}
      >
        <form action={signOutStaff}>
          <Button type="submit" variant="action" size="lg" fullWidth>
            Sign in as someone else
          </Button>
        </form>
      </StaffCard>
    </main>
  );
}
