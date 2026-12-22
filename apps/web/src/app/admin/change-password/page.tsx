import { StaffChangePasswordPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/admin/change-password">) {
  return <StaffChangePasswordPage appLabel="Makola Admin" searchParams={props.searchParams} />;
}
