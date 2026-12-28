import { redirect } from "next/navigation";
import { safeNextPath } from "@makola/auth";
import { Button } from "@makola/ui";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { appEntries, readDeployment, workspaceInstanceId } from "@makola/config";
import { getMyWorkspaces, getStaffContext, requireStaff } from "@/lib/auth/staff";
import { ChangePasswordPanel } from "./ChangePasswordPanel";
import { MfaPanel } from "./MfaPanel";
import { StaffCard } from "./StaffCard";
import { StaffSignIn } from "./StaffSignIn";
import { AppChooser } from "./AppChooser";
import styles from "./staff.module.css";

/** Page bodies shared by `admin.` and `pos.` (SECURITY §12.1): one sign-in, one app chooser. */

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SIGN_IN_NOTICES: Record<string, string> = {
  handoff: "That link has expired.",
  expired: "Your session has ended.",
};

/** A shop server does not change accounts: they belong to the online system (ADR-157). */
const onlineFirst = () => readDeployment() === "site";
const ONLINE_LEAD = "Do this once in the online Admin. It reaches this shop within a minute.";

function SignOut() {
  return (
    <form action={signOutStaff}>
      <Button type="submit" variant="ghost" size="sm">
        Sign out
      </Button>
    </form>
  );
}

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
  const elsewhere = !verified && !factor && onlineFirst();
  return (
    <main className={styles.centered}>
      <StaffCard
        appLabel={appLabel}
        title={
          verified
            ? "You are signed in"
            : factor
              ? "Enter your code"
              : elsewhere
                ? "Set up two-step sign-in"
                : "Two-step sign-in"
        }
        lead={elsewhere ? ONLINE_LEAD : undefined}
        foot={<SignOut />}
      >
        {elsewhere ? null : <MfaPanel factorId={factor?.id ?? null} next={next} verified={verified} />}
      </StaffCard>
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
      <StaffCard
        appLabel={appLabel}
        title="Choose your password"
        lead={onlineFirst() ? ONLINE_LEAD : undefined}
        foot={<SignOut />}
      >
        {onlineFirst() ? null : <ChangePasswordPanel next={next} />}
      </StaffCard>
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
    instanceId: workspaceInstanceId(e.instance),
  }));
  return (
    <main className={styles.centered}>
      <StaffCard
        appLabel={appLabel}
        title={
          apps.length > 0 ? "Choose an app" : instances.length > 0 ? "No apps yet" : "No app has been assigned to you"
        }
        lead={apps.length > 0 ? context.session.display_name : "Ask a manager."}
        foot={<SignOut />}
      >
        {apps.length > 0 ? (
          <AppChooser
            apps={apps}
            error={first(params.error) === "switch" ? "That app could not be opened. Try again." : null}
          />
        ) : null}
      </StaffCard>
    </main>
  );
}
