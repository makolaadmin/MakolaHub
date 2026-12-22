import { redirect } from "next/navigation";
import { UserX } from "lucide-react";
import { safeNextPath } from "@makola/auth";
import { Button, EmptyState } from "@makola/ui";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { appEntries, workspaceInstanceId } from "@makola/config";
import { getMyWorkspaces, getStaffContext, requireStaff } from "@/lib/auth/staff";
import { ChangePasswordPanel } from "./ChangePasswordPanel";
import { MfaPanel } from "./MfaPanel";
import { StaffShell } from "./StaffShell";
import { StaffSignIn } from "./StaffSignIn";
import { AppChooser } from "./AppChooser";
import styles from "./staff.module.css";

/** Page bodies shared by `admin.` and `pos.` (SECURITY §12.1): one sign-in, one app chooser. */

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SIGN_IN_NOTICES: Record<string, string> = {
  signed_out: "You are signed out of every Makola staff site.",
  handoff: "That workspace link has expired. Sign in again to continue.",
  expired: "Your session has ended. Sign in again.",
};

export async function StaffSignInPage({ appLabel, searchParams }: { appLabel: string; searchParams: SearchParams }) {
  const params = await searchParams;
  const context = await getStaffContext();
  const key = Object.keys(SIGN_IN_NOTICES).find((k) => first(params[k]) !== undefined);
  return (
    <StaffSignIn
      appLabel={appLabel}
      next={safeNextPath(first(params.next))}
      notice={key ? (SIGN_IN_NOTICES[key] ?? null) : null}
      signedInAs={context?.session.display_name ?? null}
    />
  );
}

export async function StaffMfaPage({ appLabel, searchParams }: { appLabel: string; searchParams: SearchParams }) {
  const params = await searchParams;
  const { client, session } = await requireStaff({ allowPendingMfa: true });
  const next = safeNextPath(first(params.next));
  // No redirect when verified: the page re-renders after the action, whose result
  // (a redirect or a handoff to the other host) must win.
  const verified = !session.mfa_required || session.mfa_verified;
  const { data } = await client.auth.mfa.listFactors();
  const factor = data?.totp.find((f) => f.status === "verified") ?? null;
  return (
    <main className={styles.centered}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <p className={styles.eyebrow}>{appLabel}</p>
          <h1 className={styles.title}>
            {verified ? "Two-step sign-in complete" : factor ? "Enter your code" : "Set up two-step sign-in"}
          </h1>
        </div>
        <MfaPanel factorId={factor?.id ?? null} next={next} verified={verified} />
        <form action={signOutStaff}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}

export async function StaffChangePasswordPage({
  appLabel,
  searchParams,
}: {
  appLabel: string;
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const { session } = await requireStaff({ allowPendingMfa: true, allowPasswordChange: true });
  const next = safeNextPath(first(params.next));
  // Nothing to change: go on (the MFA step and the landing check the rest).
  if (!session.must_change_password) redirect(next ?? "/");
  return (
    <main className={styles.centered}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <p className={styles.eyebrow}>{appLabel}</p>
          <h1 className={styles.title}>Choose your password</h1>
        </div>
        <ChangePasswordPanel next={next} />
        <form action={signOutStaff}>
          <Button type="submit" variant="ghost" size="sm">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}

export async function StaffWorkspacesPage({
  appLabel,
  searchParams,
}: {
  appLabel: string;
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const context = await requireStaff();
  const instances = await getMyWorkspaces();
  const apps = appEntries(instances).map((e) => ({
    app: e.app,
    label: e.label,
    description: e.description,
    instanceId: workspaceInstanceId(e.instance),
  }));
  return (
    <StaffShell appLabel={appLabel} current="Apps" context={context}>
      <div className={`${styles.card} ${styles.wide}`}>
        <div className={styles.brand}>
          <h1 className={styles.title}>Choose an app</h1>
        </div>
        {instances.length === 0 ? (
          <EmptyState icon={<UserX aria-hidden="true" />} title="No app has been assigned to you" headingLevel={2}>
            Ask your manager to assign you a role.
          </EmptyState>
        ) : apps.length === 0 ? (
          <EmptyState icon={<UserX aria-hidden="true" />} title="Your apps are not available yet" headingLevel={2}>
            They open when their screens arrive. Ask your manager if you need access sooner.
          </EmptyState>
        ) : (
          <AppChooser
            apps={apps}
            error={first(params.error) === "switch" ? "That app could not be opened. Try again." : null}
          />
        )}
      </div>
    </StaffShell>
  );
}
