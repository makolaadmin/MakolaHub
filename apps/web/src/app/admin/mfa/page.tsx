import { StaffMfaPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/admin/mfa">) {
  return <StaffMfaPage appLabel="Makola Admin" searchParams={props.searchParams} />;
}
