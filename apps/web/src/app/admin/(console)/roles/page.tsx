import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { NewRoleButton } from "@/components/admin/team/NewRoleButton";
import { RolesTable } from "@/components/admin/team/RolesTable";
import styles from "@/components/admin/admin.module.css";
import { getStaffOptions, listRoles } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Roles and permissions · Makola Admin" };

/** Admin → Roles and permissions (FR-A-03, ADR-082): the ready-made roles and the admin's own. */
export default async function RolesPage() {
  const { context } = await requireWorkspace("admin.platform");
  const [roles, options] = await Promise.all([listRoles(context.client), getStaffOptions(context.client)]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Roles and permissions</h1>
            <p className={styles.productsCount}>What each role may do, and who has it</p>
          </div>
          {roles ? <NewRoleButton /> : null}
        </header>
        {roles && options ? (
          <RolesTable roles={roles} permissions={options.permissions} />
        ) : (
          <Notice tone="warn">Only the admin manages roles.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
