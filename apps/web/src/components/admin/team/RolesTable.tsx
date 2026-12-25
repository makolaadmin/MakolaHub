"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { peopleCount, type PermissionInfo, type RoleInfo } from "@/lib/admin/permissions";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";

/** Every role (ADR-082): the admin's own first, then the ready-made ones. */
export function RolesTable({
  roles,
  permissions,
}: {
  roles: readonly RoleInfo[];
  permissions: readonly PermissionInfo[];
}) {
  const router = useRouter();
  const { rows, pager } = usePages(roles);
  const live = new Set(permissions.filter((p) => p.is_live).map((p) => p.key));
  return (
    <section className={adminStyles.productsCard} aria-label="Roles">
      <div className={styles.tableScroll}>
        <table className={`${adminStyles.table} ${styles.rolesTable}`} aria-label="Roles">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col" className={styles.colDescription}>
                Description
              </th>
              <th scope="col" className={styles.colPermissions}>
                Permissions
              </th>
              <th scope="col" className={styles.colPeople}>
                People
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((role) => {
              const link = `/roles/${role.id}`;
              return (
                <tr
                  key={role.id}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a, button")) return;
                    router.push(link);
                  }}
                >
                  <td>
                    <Link className={styles.name} href={link}>
                      {role.name}
                    </Link>
                  </td>
                  <td className={`${styles.muted} ${styles.colDescription}`}>{role.description}</td>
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
      <Pager {...pager} quiet />
    </section>
  );
}
