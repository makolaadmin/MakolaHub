"use server";

import { redirect } from "next/navigation";
import { readDeployment, workspaceInstanceId } from "@makola/config";
import { safeNextPath } from "@makola/auth";
import {
  clearSessionCookies,
  createEphemeralClient,
  createSessionClient,
  isStaffClaims,
  type ApiClient,
  type MakolaClaims,
} from "@makola/auth/server";
import {
  beginStaffSignIn,
  endPasswordSession,
  finishStaffSignIn,
  passwordSignIn,
  recordStaffPasswordChanged,
  startStaffSessionFamily,
} from "@makola/database/admin";
import { landingAfterSignIn, openInstance, type HandoffPayload } from "./landing";
import { newPasswordProblem } from "./password";
import { clientIpHash, padResponse } from "./request";
import { currentStaffApp, fetchWorkspaces, requireStaff, type StaffSession } from "./staff";

/**
 * Staff sign-in, sign-out, workspace switching and TOTP (ADR-040, ADR-047;
 * SECURITY §8, §12). Server Actions: Next.js refuses cross-origin calls, and
 * every step is checked again by the database.
 */

export interface StaffFormState {
  readonly error?: string;
  /** What was typed, so a wrong password does not empty the username field. */
  readonly username?: string;
  readonly handoff?: HandoffPayload;
}

const SIGN_IN_FLOOR_MS = 900;
const INCORRECT = "The username or password is incorrect.";
const THROTTLED = "Too many attempts. Wait 15 minutes, then try again.";

function text(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}

export async function signInStaff(_previous: StaffFormState, form: FormData): Promise<StaffFormState> {
  const app = await currentStaffApp();
  const username = text(form, "username", 64).trim();
  const password = text(form, "password", 200);
  const next = safeNextPath(form.get("next"));
  const started = Date.now();

  let outcome: "ok" | "incorrect" | "throttled" = "incorrect";
  let client: ApiClient | null = null;
  try {
    const start = await beginStaffSignIn(username, await clientIpHash());
    if (!start.allowed) {
      outcome = "throttled";
    } else if (start.loginEmail && password) {
      // Sign in without cookies first: nothing is stored until the account type is
      // checked and the session is registered in a new family. The password check
      // goes through the server key (ADR-081), so it works with CAPTCHA on.
      const session = await passwordSignIn(start.loginEmail, password);
      if (session) {
        const { data: verified } = await createEphemeralClient().auth.getClaims(session.accessToken);
        const claims = (verified?.claims ?? null) as MakolaClaims | null;
        if (claims && isStaffClaims(claims)) {
          await startStaffSessionFamily(claims.session_id, app);
          client = await createSessionClient("staff");
          const { error: storeError } = await client.auth.setSession({
            access_token: session.accessToken,
            refresh_token: session.refreshToken,
          });
          if (!storeError) outcome = "ok";
        } else {
          await endPasswordSession(session.accessToken);
        }
      }
    }
    if (start.attemptId !== null) await finishStaffSignIn(start.attemptId, outcome === "ok");
  } finally {
    await padResponse(started, SIGN_IN_FLOOR_MS);
  }

  if (outcome === "throttled") return { error: THROTTLED, username };
  if (outcome !== "ok" || !client) return { error: INCORRECT, username };

  const { data: session } = await client.rpc("my_staff_session");
  const live = session as unknown as StaffSession | null;
  if (live?.must_change_password) {
    redirect(next ? `/change-password?next=${encodeURIComponent(next)}` : "/change-password");
  }
  if (live?.mfa_required && !live.mfa_verified) {
    redirect(next ? `/mfa?next=${encodeURIComponent(next)}` : "/mfa");
  }
  return land(client, next);
}

async function land(client: ApiClient, next: string | null): Promise<StaffFormState> {
  const result = await landingAfterSignIn(client, await currentStaffApp(), next);
  if (result.kind === "redirect") redirect(result.path);
  return { handoff: result.handoff };
}

/** Ends the whole session family: this host and every other staff host (§12.4). */
export async function signOutStaff(): Promise<void> {
  const client = await createSessionClient("staff");
  await client.rpc("end_my_session_family");
  await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  await clearSessionCookies("staff");
  redirect("/sign-in?signed_out=1");
}

/**
 * "Continue" for a signed-in staff member (the sign-in page when already signed
 * in, the two-step page once verified): the same landing as sign-in, so nobody is
 * sent to "Choose an app" when an application is available (ADR-060).
 */
export async function continueToLanding(_previous: StaffFormState, form: FormData): Promise<StaffFormState> {
  const { client } = await requireStaff();
  return land(client, safeNextPath(form.get("next")));
}

/** Opens one of the caller's workspaces: a redirect here, or a handoff to the other host. */
export async function openWorkspace(_previous: StaffFormState, form: FormData): Promise<StaffFormState> {
  const { client } = await requireStaff();
  const wanted = text(form, "workspace", 200);
  const instance = (await fetchWorkspaces(client)).find((i) => workspaceInstanceId(i) === wanted);
  if (!instance || instance.status !== "available") return { error: "That workspace is not available to you." };
  const result = await openInstance(client, await currentStaffApp(), instance);
  if (result.kind === "redirect") redirect(result.path);
  return { handoff: result.handoff };
}

// ---------------------------------------------------------------------------
// TOTP (SECURITY §8). Enrolment is forced for roles with MFA-marked permissions;
// a verification is recorded on the family, so other staff hosts do not ask again.
// ---------------------------------------------------------------------------

export interface EnrolmentState extends StaffFormState {
  readonly factorId?: string;
  readonly qrCode?: string;
  readonly secret?: string;
}

// Accounts belong to the online system: what a shop server changed in one, the next copy
// of the accounts would undo (ADR-157).
const ONLINE_ONLY = "Do this in the online Admin. It reaches this shop within a minute.";

export async function startTotpEnrolment(): Promise<EnrolmentState> {
  if (readDeployment() === "site") return { error: ONLINE_ONLY };
  const { client } = await requireStaff({ allowPendingMfa: true });
  const { data: factors } = await client.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      await client.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "Makola staff" });
  if (error || !data) return { error: "The authenticator could not be set up. Try again." };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyTotp(previous: EnrolmentState, form: FormData): Promise<EnrolmentState> {
  const { client } = await requireStaff({ allowPendingMfa: true });
  const code = text(form, "code", 10).replace(/\s/g, "");
  const factorId = text(form, "factorId", 64);
  const next = safeNextPath(form.get("next"));
  if (!/^\d{6}$/.test(code)) return { ...previous, error: "Enter the 6-digit code." };

  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ...previous, error: "That code is not valid. Try the next one." };
  const { error: recordError } = await client.rpc("record_session_mfa");
  if (recordError) return { ...previous, error: "Something went wrong. Try again." };
  return land(client, next);
}

// ---------------------------------------------------------------------------
// The first-sign-in password change (ADR-073; SECURITY §8): after an invitation or a
// reset the employee replaces the temporary password before anything else. The
// server sets it with the secret key for the signed-in account only, then the
// database lets the employee's permissions count again.
// ---------------------------------------------------------------------------

export async function changeStaffPassword(_previous: StaffFormState, form: FormData): Promise<StaffFormState> {
  if (readDeployment() === "site") return { error: ONLINE_ONLY };
  const { client, session } = await requireStaff({ allowPendingMfa: true, allowPasswordChange: true });
  // Only the change a reset asks for (MAK-028). A Server Action is a public endpoint, so the
  // page's own redirect is no defence: without this, any staff session, a borrowed one or one
  // left at a till, could set a new password without knowing the current one.
  if (!session.must_change_password) {
    return { error: "Your password does not need changing. Sign in again if you expected this page." };
  }
  const password = text(form, "password", 200);
  const confirm = text(form, "confirm", 200);
  const next = safeNextPath(form.get("next"));
  const problem = newPasswordProblem(password, confirm, session.username);
  if (problem) return { error: problem };

  const { data } = await client.auth.getClaims();
  const claims = (data?.claims ?? null) as MakolaClaims | null;
  if (!claims || !isStaffClaims(claims)) return { error: "Your session has ended. Sign in again." };
  // Through the employee's own session: the auth server keeps this session and ends
  // any other. (The secret-key update would sign this session out too.)
  const { error } = await client.auth.updateUser({ password });
  if (error) {
    return {
      error: /different/i.test(error.message)
        ? "Choose a password different from the temporary one."
        : "The password could not be saved. Try again.",
    };
  }
  try {
    await recordStaffPasswordChanged(claims.sub);
  } catch {
    return { error: "The password could not be saved. Try again." };
  }

  const { data: after } = await client.rpc("my_staff_session");
  const live = after as unknown as StaffSession | null;
  if (live?.mfa_required && !live.mfa_verified) {
    redirect(next ? `/mfa?next=${encodeURIComponent(next)}` : "/mfa");
  }
  return land(client, next);
}
