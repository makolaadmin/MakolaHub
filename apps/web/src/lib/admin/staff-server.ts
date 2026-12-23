import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import type { RoleInfo } from "./permissions";
import type { StaffDetail, StaffList, StaffOptions, StaffStatus } from "./staff";

/**
 * Admin → Staff reads (M3.3, ADR-073). The database decides who appears: the admin
 * sees everyone; staff.view (Kitchen managers) sees the employees of their outlets.
 */

export async function listStaff(
  client: StaffContext["client"],
  query: string,
  status: StaffStatus | null,
): Promise<StaffList | null> {
  const { data, error } = await client.rpc("staff_list", {
    p_query: query,
    // The generated types mark nullable SQL arguments as non-null; null lists every status.
    p_status: status as string,
  });
  return error ? null : (data as unknown as StaffList);
}

export async function getStaffMember(client: StaffContext["client"], id: string): Promise<StaffDetail | null> {
  const { data, error } = await client.rpc("staff_member", { p_staff_member_id: id });
  return error || !data ? null : (data as unknown as StaffDetail);
}

/** Roles, permissions, divisions and locations to choose from; null unless the caller is the admin. */
export async function getStaffOptions(client: StaffContext["client"]): Promise<StaffOptions | null> {
  const { data, error } = await client.rpc("staff_options");
  return error || !data ? null : (data as unknown as StaffOptions);
}

/** Every role, what it gives and who has it (ADR-082); null unless the caller is the admin. */
export async function listRoles(client: StaffContext["client"]): Promise<RoleInfo[] | null> {
  const { data, error } = await client.rpc("staff_roles");
  return error || !data ? null : (data as unknown as RoleInfo[]);
}
