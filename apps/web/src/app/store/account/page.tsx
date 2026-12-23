import { CustomerAccountPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page(props: PageProps<"/store/account">) {
  return (
    <KitchenShell division="store" selected="account">
      <CustomerAccountPage searchParams={props.searchParams} />
    </KitchenShell>
  );
}
