import type { BadgeTone } from "@makola/ui";

/**
 * Admin → Staff (M3.3, ADR-073): the shapes `api.staff_list`, `api.staff_member` and
 * `api.staff_options` return, and pure wording helpers (unit-tested).
 */

export type StaffStatus = "invited" | "active" | "suspended" | "deactivated";

export interface RoleAssignment {
  readonly id: string;
  readonly role_key: string;
  readonly role: string;
  readonly division_id: string | null;
  readonly division: string | null;
  readonly location_id: string | null;
  readonly location: string | null;
  readonly granted_at: string;
  readonly granted_by: string | null;
}

export interface StaffRow {
  readonly id: string;
  readonly username: string;
  readonly display_name: string;
  readonly status: StaffStatus;
  readonly must_change_password: boolean;
  readonly created_at: string;
  readonly last_sign_in_at: string | null;
  readonly roles: readonly RoleAssignment[];
  readonly is_me: boolean;
}

export interface StaffList {
  readonly can_manage: boolean;
  readonly staff: readonly StaffRow[];
}

export interface PermissionGrant {
  readonly id: string;
  readonly permission_key: string;
  readonly description: string;
  readonly division_id: string | null;
  readonly division: string | null;
  readonly location_id: string | null;
  readonly location: string | null;
  readonly reason: string;
  readonly expires_at: string | null;
  readonly granted_at: string;
  readonly granted_by: string | null;
}

export interface WorkspaceChoice {
  readonly key: string;
  readonly label: string;
  readonly division_id: string | null;
  readonly division: string | null;
  readonly location_id: string | null;
  readonly location: string | null;
}

export interface StaffDetail extends Omit<StaffRow, "roles"> {
  readonly mfa_enrolled: boolean;
  readonly mfa_required: boolean;
  readonly can_manage: boolean;
  readonly is_last_admin: boolean;
  readonly roles: readonly RoleAssignment[];
  readonly grants: readonly PermissionGrant[];
  readonly default_workspace: { key: string; division_id: string | null; location_id: string | null } | null;
  /** The apps this employee may open, for the default choice (admin only). */
  readonly workspaces: readonly WorkspaceChoice[] | null;
}

export type RoleScope = "platform" | "division" | "any";

export interface StaffOptions {
  readonly roles: readonly { key: string; name: string; scope: RoleScope; description: string | null }[];
  readonly permissions: readonly {
    key: string;
    module: string;
    description: string;
    scope: string;
    requires_mfa: boolean;
  }[];
  readonly divisions: readonly { id: string; name: string }[];
  readonly locations: readonly { id: string; name: string }[];
}

export const STATUS: Record<StaffStatus, { label: string; tone: BadgeTone }> = {
  invited: { label: "Invited", tone: "info" },
  active: { label: "Active", tone: "good" },
  suspended: { label: "Suspended", tone: "warn" },
  deactivated: { label: "Deactivated", tone: "neutral" },
};

/** "Kitchen · All locations", "All divisions · Main Street", "Everywhere". */
export function scopeLabel(s: { division: string | null; location: string | null }): string {
  if (!s.division && !s.location) return "Everywhere";
  return `${s.division ?? "All divisions"} · ${s.location ?? "All locations"}`;
}

/** "Cashier (Kitchen)", with the location only when the role is limited to one. */
export function roleLabel(r: { role: string; division: string | null; location: string | null }): string {
  const where = [r.division, r.location].filter(Boolean).join(", ");
  return where ? `${r.role} (${where})` : r.role;
}

/** Whether a role of this scope needs, allows or refuses a division. */
export function divisionRule(scope: RoleScope): "required" | "optional" | "none" {
  return scope === "division" ? "required" : scope === "platform" ? "none" : "optional";
}

/** A username as the database accepts it, or why not. */
export function usernameProblem(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u)) {
    return "Use 3 to 32 lower-case letters, digits, dots, dashes or underscores, starting with a letter or digit.";
  }
  return null;
}

/** The list's filters from search parameters. */
export function staffFilters(params: Record<string, string | string[] | undefined>): {
  query: string;
  status: StaffStatus | null;
  role: string | null;
} {
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const s = typeof params.status === "string" ? params.status : "";
  const r = typeof params.role === "string" ? params.role : "";
  return {
    query: q,
    status: s in STATUS ? (s as StaffStatus) : null,
    // A role key, or "none" for staff without one.
    role: /^[a-z][a-z0-9_]{0,39}$/.test(r) ? r : null,
  };
}

/** The roles to filter by: every role (the admin) or the roles on the list, by name. */
export function roleChoices(
  rows: readonly StaffRow[],
  all: readonly { key: string; name: string }[] | null,
): { key: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const r of all ?? rows.flatMap((row) => row.roles.map((a) => ({ key: a.role_key, name: a.role }))))
    if (!seen.has(r.key)) seen.set(r.key, r.name);
  return [...seen].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Staff holding the role anywhere; "none" keeps those without a role. */
export function withRole(rows: readonly StaffRow[], role: string | null): readonly StaffRow[] {
  if (!role) return rows;
  return rows.filter((row) => (role === "none" ? row.roles.length === 0 : row.roles.some((a) => a.role_key === role)));
}
