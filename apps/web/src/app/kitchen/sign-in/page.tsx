import { CustomerSignInPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page(props: PageProps<"/kitchen/sign-in">) {
  return (
    <KitchenShell selected="account">
      <CustomerSignInPage searchParams={props.searchParams} />
    </KitchenShell>
  );
}
