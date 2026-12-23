import { CustomerPasswordPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page() {
  return (
    <KitchenShell division="store" selected="account">
      <CustomerPasswordPage />
    </KitchenShell>
  );
}
