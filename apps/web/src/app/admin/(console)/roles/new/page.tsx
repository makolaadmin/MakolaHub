import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { PageHeader } from "@/components/admin/PageHeader";
import { RoleEditor } from "@/components/admin/team/RoleEditor";
import { getStaffOptions, listRoles } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "New role · Makola Admin" };

/** A new role, blank or copied from another (`?from=` its key; ADR-082). */
export default async function NewRolePage({ searchParams }: PageProps<"/admin/roles/new">) {
  const { context } = await requireWorkspace("admin.platform");
  const [roles, options, params] = await Promise.all([
    listRoles(context.client),
    getStaffOptions(context.client),
    searchParams,
  ]);
  const from = roles?.find((r) => r.key === params.from) ?? null;
  return (
    <AdminShell context={context} canvas>
      <div className={adminStyles.editorPage}>
        <PageHeader
          sticky
          title={from ? `Copy of ${from.name}` : "New role"}
          actions={
            <Link className={adminStyles.backLink} href="/roles">
              All roles
            </Link>
          }
        />
        {roles && options ? (
          <RoleEditor role={null} copyOf={from} permissions={options.permissions} />
        ) : (
          <Notice tone="warn">Only the admin manages roles.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
