import { StaffWorkspacesPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/pos/workspaces">) {
  return <StaffWorkspacesPage appLabel="Makola POS" searchParams={props.searchParams} />;
}
