import { CustomerAccountPage } from "@/components/customer-auth/pages";

export default function Page(props: PageProps<"/store/account">) {
  return <CustomerAccountPage searchParams={props.searchParams} />;
}
