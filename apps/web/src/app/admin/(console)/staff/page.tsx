import type { Metadata } from "next";
import { Eye } from "lucide-react";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { InviteStaff } from "@/components/admin/team/InviteStaff";
import { StaffTable } from "@/components/admin/team/StaffTable";
import styles from "@/components/admin/admin.module.css";
import { showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { inDivision, roleChoices, staffFilters, withRole } from "@/lib/admin/staff";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { getStaffOptions, listStaff } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Staff · Makola Admin" };

/** Admin → Staff (M3.3, FR-M-11, ADR-073): the admin manages; Kitchen managers see their outlets' staff. */
export default async function StaffPage({ searchParams }: PageProps<"/admin/staff">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const params = await searchParams;
  const { query, status, role } = staffFilters(params);
  const [list, options, timeZone, scopes] = await Promise.all([
    listStaff(context.client, query, status),
    getStaffOptions(context.client),
    staffTimeZone(context.client, instances),
    divisionScopes(instances, "staff.view"),
  ]);
  // One list of people (ADR-093); who sees both divisions' may narrow it to one.
  const divisions = scopes.map((s) => s.code);
  const show = showOf(params.show, divisions);
  const divisionId = scopes.find((s) => s.code === show)?.id ?? null;

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Staff</h1>
            <p className={styles.productsCount}>Who signs in, and what each person may do</p>
          </div>
          {list?.can_manage && options ? (
            <InviteStaff options={options} />
          ) : list ? (
            <span className={styles.viewOnly} title="The admin manages staff.">
              <Eye aria-hidden="true" />
              View only
            </span>
          ) : null}
        </header>
        {list ? (
          <StaffTable
            rows={withRole(inDivision(list.staff, divisionId), role)}
            divisions={divisions}
            show={show}
            query={query}
            status={status}
            role={role}
            roles={roleChoices(list.staff, options?.roles ?? null)}
            timeZone={timeZone}
          />
        ) : (
          <Notice tone="warn">Staff are not available to you.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
