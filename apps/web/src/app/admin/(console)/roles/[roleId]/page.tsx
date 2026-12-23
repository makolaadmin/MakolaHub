import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { PageHeader } from "@/components/admin/PageHeader";
import { RoleEditor } from "@/components/admin/team/RoleEditor";
import { getStaffOptions, listRoles } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Role · Makola Admin" };

/** One role (ADR-082): the admin changes their own roles; ready-made ones are shown and copied. */
export default async function RolePage({ params }: PageProps<"/admin/roles/[roleId]">) {
  const { context } = await requireWorkspace("admin.platform");
  const { roleId } = await params;
  const [roles, options] = await Promise.all([listRoles(context.client), getStaffOptions(context.client)]);
  const role = roles?.find((r) => r.id === roleId);
  if (!role || !options) notFound();
  return (
    <AdminShell context={context} canvas>
      <div className={adminStyles.editorPage}>
        <PageHeader
          sticky
          title={role.name}
          actions={
            <Link className={adminStyles.backLink} href="/roles">
              All roles
            </Link>
          }
        />
        {/* A saved change starts the form again from what was saved. */}
        <RoleEditor
          key={`${role.name}|${role.description}|${role.permissions.join()}`}
          role={role}
          copyOf={null}
          permissions={options.permissions}
        />
      </div>
    </AdminShell>
  );
}
