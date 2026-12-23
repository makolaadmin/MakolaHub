import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import {
  appEntries,
  workspaceInstanceId,
  type DivisionCode,
  type WorkspaceInstance,
  type WorkspaceKey,
} from "@makola/config";
import { createSessionClient, getVerifiedClaims, isStaffClaims, type ApiClient } from "@makola/auth/server";
import { getCurrentApp } from "@/lib/current-app";
import type { AppChoice } from "@/components/staff/AppSwitcher";
import { requestPath } from "./request";

/**
 * Staff sessions on `admin.` and `pos.` (ADR-040, ADR-047). Every staff page asks
 * the database for the live session (`api.my_staff_session`), so a family ended
 * on another host stops working here at once, before the access token expires.
 * Hidden links are never the protection: pages call `requireWorkspace` and the
 * database checks every row again.
 */

export type StaffApp = "admin" | "pos";

export interface StaffSession {
  readonly staff_member_id: string;
  readonly username: string;
  readonly display_name: string;
  readonly status: "active" | "invited";
  readonly must_change_password: boolean;
  readonly family_id: string;
  readonly started_at: string;
  readonly expires_at: string;
  readonly app: StaffApp;
  readonly mfa_verified: boolean;
  readonly mfa_required: boolean;
}

export interface StaffContext {
  readonly client: ApiClient;
  readonly session: StaffSession;
}

export async function currentStaffApp(): Promise<StaffApp> {
  const app = await getCurrentApp();
  if (app !== "admin" && app !== "pos") throw new Error(`not a staff app: ${app}`);
  return app;
}

/** The live staff session of this request, or null. Cached per request. */
export const getStaffContext = cache(async (): Promise<StaffContext | null> => {
  const client = await createSessionClient("staff");
  const claims = await getVerifiedClaims(client);
  if (!claims || !isStaffClaims(claims)) return null;
  const { data, error } = await client.rpc("my_staff_session");
  if (error) throw new Error(`my_staff_session: ${error.message}`);
  if (!data) return null;
  return { client, session: data as unknown as StaffSession };
});

/** The caller's workspace instances (navigation only). Cached per request. */
export const getMyWorkspaces = cache(async (): Promise<WorkspaceInstance[]> => {
  const context = await getStaffContext();
  if (!context) return [];
  return fetchWorkspaces(context.client);
});

/**
 * What the caller may do in each division (navigation, and pages that need a permission
 * of their own; ADR-082). Cached per request; keys that need two-step sign-in drop out without it.
 */
export const getMyPermissions = cache(async (): Promise<Partial<Record<DivisionCode, readonly string[]>>> => {
  const context = await getStaffContext();
  if (!context) return {};
  const { data, error } = await context.client.rpc("my_access");
  if (error) throw new Error(`my_access: ${error.message}`);
  const outlets =
    (data as { outlets?: { division_code: DivisionCode; permissions: string[] }[] } | null)?.outlets ?? [];
  const mine: Partial<Record<DivisionCode, string[]>> = {};
  for (const o of outlets) {
    mine[o.division_code] = [...new Set([...(mine[o.division_code] ?? []), ...o.permissions])];
  }
  return mine;
});

/** The applications the caller may open, for the app switcher (ADR-050). */
export async function getMyApps(): Promise<AppChoice[]> {
  return appEntries(await getMyWorkspaces()).map((e) => ({
    app: e.app,
    label: e.label,
    instanceId: workspaceInstanceId(e.instance),
  }));
}

export async function fetchWorkspaces(client: ApiClient): Promise<WorkspaceInstance[]> {
  const { data, error } = await client.rpc("my_workspaces");
  if (error) throw new Error(`my_workspaces: ${error.message}`);
  return (data ?? []) as unknown as WorkspaceInstance[];
}

/**
 * A live staff session or a redirect to sign-in (with `next`). Employees whose
 * roles need MFA go to the TOTP step first (SECURITY §8).
 */
export async function requireStaff(
  options: { allowPendingMfa?: boolean; allowPasswordChange?: boolean } = {},
): Promise<StaffContext> {
  const context = await getStaffContext();
  const path = await requestPath();
  if (!context) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  // A temporary password (invitation or reset, ADR-073) is changed first; until then
  // the database grants nothing anyway.
  if (!options.allowPasswordChange && context.session.must_change_password) {
    redirect(`/change-password?next=${encodeURIComponent(path)}`);
  }
  if (!options.allowPendingMfa && context.session.mfa_required && !context.session.mfa_verified) {
    redirect(`/mfa?next=${encodeURIComponent(path)}`);
  }
  return context;
}

/**
 * The caller's available instances of a workspace on this host, or the 403 page.
 * Several keys admit any of them (a page shared by the Kitchen and the Store).
 * This is the application and module check; the database repeats it per row.
 */
export async function requireWorkspace(
  key: WorkspaceKey | readonly WorkspaceKey[],
  filter: { divisionCode?: string | null; permission?: string } = {},
): Promise<{ context: StaffContext; instances: WorkspaceInstance[] }> {
  const context = await requireStaff();
  const app = await currentStaffApp();
  const keys: readonly string[] = typeof key === "string" ? [key] : key;
  const instances = (await getMyWorkspaces()).filter(
    (i) =>
      keys.includes(i.key) &&
      i.app === app &&
      i.status === "available" &&
      (!filter.divisionCode || i.division_code === filter.divisionCode),
  );
  if (instances.length === 0) forbidden();
  // A page with a permission of its own: the workspace opens for any of several (ADR-082).
  if (filter.permission) {
    const mine = await getMyPermissions();
    const held = instances.some((i) => mine[i.division_code as DivisionCode]?.includes(filter.permission!));
    if (!held) forbidden();
  }
  return { context, instances };
}
