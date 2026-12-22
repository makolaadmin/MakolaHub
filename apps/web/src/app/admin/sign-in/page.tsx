import { StaffSignInPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/admin/sign-in">) {
  return <StaffSignInPage appLabel="Makola Admin" searchParams={props.searchParams} />;
}
