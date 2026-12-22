import { CustomerSignUpPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page() {
  return (
    <KitchenShell selected="account">
      <CustomerSignUpPage />
    </KitchenShell>
  );
}
