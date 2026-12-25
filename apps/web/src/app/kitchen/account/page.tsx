import { CustomerAccountPage } from "@/components/customer-auth/pages";
import { KitchenFrame } from "@/components/kitchen/KitchenFrame";

export default function Page(props: PageProps<"/kitchen/account">) {
  return (
    <KitchenFrame account>
      <CustomerAccountPage searchParams={props.searchParams} />
    </KitchenFrame>
  );
}
