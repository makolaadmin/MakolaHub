import { CustomerSignInPage } from "@/components/customer-auth/pages";

export default function Page(props: PageProps<"/store/sign-in">) {
  return <CustomerSignInPage searchParams={props.searchParams} />;
}
