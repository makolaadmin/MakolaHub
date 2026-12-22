import { StaffSignInPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/pos/sign-in">) {
  return <StaffSignInPage appLabel="Makola POS" searchParams={props.searchParams} />;
}
