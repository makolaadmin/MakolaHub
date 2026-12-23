import { CustomerForgotPasswordPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

export default function Page() {
  return (
    <KitchenShell division="store" selected="account">
      <CustomerForgotPasswordPage />
    </KitchenShell>
  );
}
