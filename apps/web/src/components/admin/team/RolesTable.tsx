"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { peopleCount, type PermissionInfo, type RoleInfo } from "@/lib/admin/permissions";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";

/** Every role (ADR-082): the admin's own first, then the ready-made ones. */
export function RolesTable({
  roles,
  permissions,
}: {
  roles: readonly RoleInfo[];
  permissions: readonly PermissionInfo[];
}) {
  const router = useRouter();
  const live = new Set(permissions.filter((p) => p.is_live).map((p) => p.key));
  return (
    <section className={adminStyles.productsCard} aria-label="Roles">
      <div className={styles.tableScroll}>
        <table className={`${adminStyles.table} ${styles.staffTable}`} aria-label="Roles">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col">Description</th>
              <th scope="col">Permissions</th>
              <th scope="col">People</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((role) => {
              const link = `/roles/${role.id}`;
              return (
                <tr
                  key={role.id}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a, button")) return;
                    router.push(link);
                  }}
                >
                  <td className={styles.nowrap}>
                    <Link className={styles.name} href={link}>
                      {role.name}
                    </Link>
                    {role.is_system ? <span className={styles.muted}> · Ready-made</span> : null}
                  </td>
                  <td className={styles.muted}>{role.description}</td>
                  <td className={styles.nowrap}>
                    {role.permissions.filter((k) => live.has(k)).length} of {live.size}
                  </td>
                  <td>{peopleCount(role)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
