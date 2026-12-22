import { StaffWorkspacesPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/admin/workspaces">) {
  return <StaffWorkspacesPage appLabel="Makola Admin" searchParams={props.searchParams} />;
}
