import { CustomerSignInPage } from "@/components/customer-auth/pages";
import { KitchenFrame } from "@/components/kitchen/KitchenFrame";

export default function Page(props: PageProps<"/kitchen/sign-in">) {
  return (
    <KitchenFrame account>
      <CustomerSignInPage searchParams={props.searchParams} />
    </KitchenFrame>
  );
}
