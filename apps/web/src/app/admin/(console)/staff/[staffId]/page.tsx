import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import adminStyles from "@/components/admin/admin.module.css";
import { PageHeader } from "@/components/admin/PageHeader";
import { StaffDetailView } from "@/components/admin/team/StaffDetailView";
import { STATUS } from "@/lib/admin/staff";
import { staffTimeZone } from "@/lib/admin/customers-server";
import { getStaffMember, getStaffOptions } from "@/lib/admin/staff-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Staff member · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One employee (M3.3, ADR-073): the database decides who may see and who may change them. */
export default async function StaffMemberPage({ params }: PageProps<"/admin/staff/[staffId]">) {
  const { context, instances } = await requireWorkspace(["admin.kitchen", "admin.store"]);
  const { staffId } = await params;
  if (!UUID.test(staffId)) notFound();
  const [member, options, timeZone] = await Promise.all([
    getStaffMember(context.client, staffId),
    getStaffOptions(context.client),
    staffTimeZone(context.client, instances),
  ]);
  if (!member) notFound();
  const status = STATUS[member.status];

  return (
    <AdminShell context={context} canvas>
      <div className={adminStyles.editorPage}>
        <PageHeader
          sticky
          title={member.display_name}
          actions={
            <>
              <Badge tone={status.tone}>{status.label}</Badge>
              <Link className={adminStyles.backLink} href="/staff">
                All staff
              </Link>
            </>
          }
        />
        <StaffDetailView member={member} options={options} timeZone={timeZone} />
      </div>
    </AdminShell>
  );
}
