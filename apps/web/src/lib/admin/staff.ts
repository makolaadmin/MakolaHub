import type { BadgeTone } from "@makola/ui";
import type { AccessItem, PermissionInfo } from "./permissions";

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
  readonly label: string;
  /** What came along because the permission needs it (ADR-082). */
  readonly includes: readonly string[];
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

/** What anyone who sees the employee may read (ADR-086). */
export interface StaffWorkDetails {
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly job_title: string | null;
  readonly start_date: string | null;
  readonly employment_type: EmploymentType | null;
  readonly staff_number: string | null;
}

/** What only the admin may read. */
export interface StaffPersonalDetails {
  readonly emergency_name: string | null;
  readonly emergency_phone: string | null;
  readonly emergency_relationship: string | null;
  readonly date_of_birth: string | null;
  readonly address: string | null;
  readonly notes: string | null;
}

export type EmploymentType = "full_time" | "part_time" | "temporary";

export const EMPLOYMENT: Record<EmploymentType, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  temporary: "Temporary",
};

/** The longest each detail may be, as the database has it. */
export const DETAIL_LIMITS = {
  first_name: 39,
  last_name: 39,
  email: 254,
  phone: 30,
  job_title: 80,
  start_date: 10,
  employment_type: 20,
  staff_number: 30,
  emergency_name: 80,
  emergency_phone: 30,
  emergency_relationship: 40,
  date_of_birth: 10,
  address: 300,
  notes: 1000,
} as const;

export type DetailKey = keyof typeof DETAIL_LIMITS;
export type DetailsInput = Partial<Record<DetailKey, string>>;

/** What is wrong with a detail, in one short line; null when it is fine or empty. */
export function detailProblem(key: DetailKey, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (key === "email") return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : "Check the email.";
  if (key === "phone" || key === "emergency_phone") {
    const digits = v.replace(/\D/g, "").length;
    return /^\+?[0-9 ().-]+$/.test(v) && digits >= 7 && digits <= 15 ? null : "Check the phone number.";
  }
  return null;
}

/** Only known details, as text; the database checks each one. */
export function cleanDetails(raw: unknown): DetailsInput {
  if (typeof raw !== "object" || raw === null) return {};
  const out: DetailsInput = {};
  for (const key of Object.keys(DETAIL_LIMITS) as DetailKey[]) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === "string") out[key] = value.trim().slice(0, DETAIL_LIMITS[key]);
  }
  return out;
}

export interface StaffDetail extends Omit<StaffRow, "roles"> {
  readonly details: StaffWorkDetails;
  /** Null for everyone but the admin. */
  readonly personal: StaffPersonalDetails | null;
  readonly mfa_enrolled: boolean;
  readonly mfa_required: boolean;
  readonly can_manage: boolean;
  readonly is_last_admin: boolean;
  readonly roles: readonly RoleAssignment[];
  readonly grants: readonly PermissionGrant[];
  /** Every permission, where it comes from and what is missing to use it (ADR-082). */
  readonly access: readonly AccessItem[];
  readonly default_workspace: { key: string; division_id: string | null; location_id: string | null } | null;
  /** The apps this employee may open, for the default choice (admin only). */
  readonly workspaces: readonly WorkspaceChoice[] | null;
}

export type RoleScope = "platform" | "division" | "any";

export interface StaffOptions {
  readonly roles: readonly { key: string; name: string; scope: RoleScope; description: string | null }[];
  readonly permissions: readonly PermissionInfo[];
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

/** A username as the database accepts it, or why not, in one short line (it shows under the field). */
export function usernameProblem(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u)) {
    return "Use 3 to 32 letters, numbers, dots or dashes.";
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

/** Staff who work for the division: a role there, or one for every division (the admin, a location's manager). */
export function inDivision(rows: readonly StaffRow[], divisionId: string | null): readonly StaffRow[] {
  if (!divisionId) return rows;
  return rows.filter((row) => row.roles.some((a) => a.division_id === null || a.division_id === divisionId));
}

/** Staff holding the role anywhere; "none" keeps those without a role. */
export function withRole(rows: readonly StaffRow[], role: string | null): readonly StaffRow[] {
  if (!role) return rows;
  return rows.filter((row) => (role === "none" ? row.roles.length === 0 : row.roles.some((a) => a.role_key === role)));
}
