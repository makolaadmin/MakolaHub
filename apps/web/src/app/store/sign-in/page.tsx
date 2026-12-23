import { CustomerSignInPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page(props: PageProps<"/store/sign-in">) {
  return (
    <KitchenShell division="store" selected="account">
      <CustomerSignInPage searchParams={props.searchParams} />
    </KitchenShell>
  );
}
