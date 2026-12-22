import { StaffChangePasswordPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/pos/change-password">) {
  return <StaffChangePasswordPage appLabel="Makola POS" searchParams={props.searchParams} />;
}
