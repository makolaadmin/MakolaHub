import { StaffMfaPage } from "@/components/staff/pages";

export default function Page(props: PageProps<"/pos/mfa">) {
  return <StaffMfaPage appLabel="Makola POS" searchParams={props.searchParams} />;
}
