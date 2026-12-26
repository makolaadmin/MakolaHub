"use server";

import { revalidatePath } from "next/cache";
import { staffLoginDomain } from "@makola/auth";
import { readPublicEnv } from "@makola/config";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import {
  createStaffAuthUser,
  deleteUnusedStaffAuthUser,
  removeStaffMfaFactors,
  setStaffPassword,
} from "@makola/database/admin";
import { temporaryPassword } from "@/lib/auth/password";
import { requireStaff } from "@/lib/auth/staff";
import { cleanDetails, type DetailsInput } from "./staff";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Staff changes (M3.3, ADR-073). Only the admin manages staff: every call is
 * checked by the database with the admin's own session (platform-wide staff.manage,
 * two-step verification) before the secret key creates an account, sets a password or
 * removes an authenticator.
 */

export interface StaffActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** A temporary password, shown to the admin once (invitation or reset). */
  readonly password?: string;
  readonly staffMemberId?: string;
}

const FORBIDDEN =
  "Only the admin manages staff, signed in with two-step verification. Sign out and back in if you just set it up.";

function friendly(message: string): StaffActionResult {
  const owner = notOwnerMessage(message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED": {
      // "you cannot change your own access" is worth showing as it is.
      const text = message.split(": ").slice(1).join(": ");
      return { ok: false, error: text.includes("your own") ? text[0]!.toUpperCase() + text.slice(1) + "." : FORBIDDEN };
    }
    case "NOT_FOUND":
      return { ok: false, error: "That no longer exists. Refresh the page." };
    case "INVALID_INPUT": {
      const text = message.split(": ").slice(1).join(": ");
      return { ok: false, error: text ? text[0]!.toUpperCase() + text.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/staff-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (id: unknown): id is string => typeof id === "string" && UUID.test(id);
const optionalId = (id: unknown): string | null => (isId(id) ? id : null);
const CHECK = { ok: false, error: "Check the details." } as const;

function refresh(staffMemberId?: string) {
  revalidatePath("/staff");
  if (staffMemberId) revalidatePath(`/staff/${staffMemberId}`);
}

async function rpc(fn: string, args: Record<string, unknown>, staffMemberId?: string): Promise<StaffActionResult> {
  const { client } = await requireStaff();
  const { error } = await client.rpc(fn as never, args as never);
  refresh(staffMemberId);
  return error ? friendly(error.message) : { ok: true };
}

export interface RoleInput {
  readonly role_key: string;
  readonly division_id: string | null;
  readonly location_id: string | null;
}

const cleanRole = (r: RoleInput) => ({
  role_key: String(r.role_key ?? "").slice(0, 64),
  division_id: optionalId(r.division_id),
  location_id: optionalId(r.location_id),
});

/**
 * Invites an employee: the database checks everything, the server creates the
 * sign-in account with a temporary password, then the database adds the employee
 * and their roles. The password is returned once, for the admin to pass on.
 */
export async function inviteStaff(input: {
  username: string;
  /** First and last name; email and phone when given. */
  details: DetailsInput;
  roles: readonly RoleInput[];
}): Promise<StaffActionResult> {
  const { client } = await requireStaff();
  const username = String(input.username ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 32);
  const details = cleanDetails(input.details);
  if (!details.first_name || !details.last_name) return { ok: false, error: "Give a first and a last name." };
  const displayName = `${details.first_name} ${details.last_name}`;
  const roles = (Array.isArray(input.roles) ? input.roles : []).slice(0, 10).map(cleanRole);

  const check = await client.rpc("check_new_staff", {
    p_username: username,
    p_display_name: displayName,
    p_roles: roles,
    p_details: details,
  });
  if (check.error) return friendly(check.error.message);

  const staffMemberId = crypto.randomUUID();
  const password = temporaryPassword();
  let authUserId: string;
  try {
    authUserId = await createStaffAuthUser(staffMemberId, staffLoginDomain(readPublicEnv()), password);
  } catch {
    return { ok: false, error: "The sign-in account could not be created. Try again." };
  }
  const { error } = await client.rpc("create_staff_member", {
    p_staff_member_id: staffMemberId,
    p_auth_user_id: authUserId,
    p_username: username,
    p_display_name: displayName,
    p_roles: roles,
    p_details: details,
  });
  if (error) {
    await deleteUnusedStaffAuthUser(authUserId).catch(() => undefined);
    return friendly(error.message);
  }
  refresh(staffMemberId);
  return { ok: true, password, staffMemberId };
}

/** Signs the employee out everywhere and gives them a new temporary password, shown once. */
export async function resetStaffPassword(staffMemberId: string): Promise<StaffActionResult> {
  if (!isId(staffMemberId)) return CHECK;
  const { client } = await requireStaff();
  const { data, error } = await client.rpc("begin_staff_password_reset", { p_staff_member_id: staffMemberId });
  if (error) return friendly(error.message);
  const password = temporaryPassword();
  try {
    await setStaffPassword(String(data), password);
  } catch {
    return { ok: false, error: "They were signed out, but the new password could not be set. Try the reset again." };
  }
  refresh(staffMemberId);
  return { ok: true, password };
}

/**
 * Removes the employee's authenticator (a lost phone; migration 0061). The database
 * checks the admin and signs the employee out everywhere first; they set up an
 * authenticator again at next sign-in. Nobody resets their own.
 */
export async function resetStaffMfa(staffMemberId: string): Promise<StaffActionResult> {
  if (!isId(staffMemberId)) return CHECK;
  const { client } = await requireStaff();
  const { data, error } = await client.rpc("begin_staff_mfa_reset", { p_staff_member_id: staffMemberId });
  if (error) return friendly(error.message);
  try {
    await removeStaffMfaFactors(String(data));
  } catch {
    refresh(staffMemberId);
    return {
      ok: false,
      error: "They were signed out, but the authenticator could not be removed. Try the reset again.",
    };
  }
  refresh(staffMemberId);
  return { ok: true };
}

export async function setStaffStatus(staffMemberId: string, status: "active" | "suspended" | "deactivated") {
  if (!isId(staffMemberId) || !["active", "suspended", "deactivated"].includes(status)) return CHECK;
  return rpc("set_staff_status", { p_staff_member_id: staffMemberId, p_status: status }, staffMemberId);
}

/** Names, contact, work and personal details (ADR-086): the admin only, their own too. */
export async function saveStaffDetails(staffMemberId: string, details: DetailsInput) {
  if (!isId(staffMemberId)) return CHECK;
  return rpc(
    "save_staff_details",
    { p_staff_member_id: staffMemberId, p_details: cleanDetails(details) },
    staffMemberId,
  );
}

export async function assignRole(staffMemberId: string, role: RoleInput) {
  if (!isId(staffMemberId)) return CHECK;
  const r = cleanRole(role);
  return rpc(
    "assign_staff_role",
    {
      p_staff_member_id: staffMemberId,
      p_role_key: r.role_key,
      p_division_id: r.division_id,
      p_location_id: r.location_id,
    },
    staffMemberId,
  );
}

export async function revokeRole(staffMemberId: string, assignmentId: string) {
  if (!isId(staffMemberId) || !isId(assignmentId)) return CHECK;
  return rpc("revoke_staff_role", { p_assignment_id: assignmentId }, staffMemberId);
}

/** The end of an "until" date, or null for none. */
const endOf = (until: string) => (/^\d{4}-\d{2}-\d{2}$/.test(until ?? "") ? `${until}T23:59:59Z` : null);

/** What giving this permission would add beside it, in plain words (ADR-082); null when it cannot be told. */
export async function permissionNeeds(
  staffMemberId: string,
  grant: { permission_key: string; division_id: string | null; location_id: string | null; until: string },
): Promise<readonly string[] | null> {
  if (!isId(staffMemberId)) return null;
  const { client } = await requireStaff();
  const { data, error } = await client.rpc("extra_permission_needs", {
    p_staff_member_id: staffMemberId,
    p_permission_key: String(grant.permission_key ?? "").slice(0, 64),
    // The generated types mark nullable SQL arguments as non-null.
    p_division_id: optionalId(grant.division_id) as string,
    p_location_id: optionalId(grant.location_id) as string,
    p_expires_at: endOf(grant.until) ?? undefined,
  });
  return error ? null : (data as string[]);
}

export async function grantPermission(
  staffMemberId: string,
  grant: {
    permission_key: string;
    division_id: string | null;
    location_id: string | null;
    reason: string;
    until: string;
  },
) {
  if (!isId(staffMemberId)) return CHECK;
  return rpc(
    "grant_staff_permission",
    {
      p_staff_member_id: staffMemberId,
      p_permission_key: String(grant.permission_key ?? "").slice(0, 64),
      p_division_id: optionalId(grant.division_id),
      p_location_id: optionalId(grant.location_id),
      p_reason: String(grant.reason ?? "").slice(0, 300),
      p_expires_at: endOf(grant.until),
    },
    staffMemberId,
  );
}

export async function revokePermission(staffMemberId: string, grantId: string) {
  if (!isId(staffMemberId) || !isId(grantId)) return CHECK;
  return rpc("revoke_staff_permission", { p_grant_id: grantId }, staffMemberId);
}

/** The app this employee opens after sign-in; null = the first they may use. */
export async function setDefaultApp(
  staffMemberId: string,
  choice: { key: string; division_id: string | null; location_id: string | null } | null,
) {
  if (!isId(staffMemberId)) return CHECK;
  return rpc(
    "set_default_workspace",
    {
      p_staff_member_id: staffMemberId,
      p_workspace_key: choice ? String(choice.key).slice(0, 64) : null,
      p_division_id: choice ? optionalId(choice.division_id) : null,
      p_location_id: choice ? optionalId(choice.location_id) : null,
    },
    staffMemberId,
  );
}

/** Creates (no id) or changes a role of the admin's own (ADR-082). A change counts at once for everyone who has it. */
export async function saveRole(input: {
  id: string | null;
  name: string;
  description: string;
  permissions: readonly string[];
}): Promise<StaffActionResult & { readonly roleId?: string }> {
  if (input.id !== null && !isId(input.id)) return CHECK;
  const { client } = await requireStaff();
  const { data, error } = await client.rpc("save_role", {
    p_role_id: input.id as string,
    p_name: String(input.name ?? "").slice(0, 80),
    p_description: String(input.description ?? "").slice(0, 300),
    p_permission_keys: (Array.isArray(input.permissions) ? input.permissions : [])
      .slice(0, 200)
      .map((k) => String(k).slice(0, 64)),
  });
  if (error) return friendly(error.message);
  revalidatePath("/roles");
  refresh();
  return { ok: true, roleId: String(data) };
}

/** Deletes a role nobody has; the audit log keeps naming it. */
export async function deleteRole(roleId: string): Promise<StaffActionResult> {
  if (!isId(roleId)) return CHECK;
  const result = await rpc("archive_role", { p_role_id: roleId });
  revalidatePath("/roles");
  return result;
}
