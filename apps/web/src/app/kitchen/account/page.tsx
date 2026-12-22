import { CustomerAccountPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page(props: PageProps<"/kitchen/account">) {
  return (
    <KitchenShell selected="account">
      <CustomerAccountPage searchParams={props.searchParams} />
    </KitchenShell>
  );
}
