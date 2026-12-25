import { CustomerPasswordPage } from "@/components/customer-auth/pages";
import { KitchenFrame } from "@/components/kitchen/KitchenFrame";

export default function Page() {
  return (
    <KitchenFrame account>
      <CustomerPasswordPage />
    </KitchenFrame>
  );
}
