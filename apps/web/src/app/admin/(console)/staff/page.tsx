import type { Metadata } from "next";
import { Eye } from "lucide-react";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { InviteStaff } from "@/components/admin/team/InviteStaff";
import { StaffTable } from "@/components/admin/team/StaffTable";
import styles from "@/components/admin/admin.module.css";
import { roleChoices, staffFilters, withRole } from "@/lib/admin/staff";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { getStaffOptions, listStaff } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Staff · Makola Admin" };

/** Admin → Staff (M3.3, FR-M-11, ADR-073): the admin manages; Kitchen managers see their outlets' staff. */
export default async function StaffPage({ searchParams }: PageProps<"/admin/staff">) {
  const { context, instances } = await requireWorkspace(["admin.kitchen", "admin.store"]);
  const { query, status, role } = staffFilters(await searchParams);
  const [list, options, timeZone] = await Promise.all([
    listStaff(context.client, query, status),
    getStaffOptions(context.client),
    staffTimeZone(context.client, instances),
  ]);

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
            rows={withRole(list.staff, role)}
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
