import { CustomerPasswordPage } from "@/components/customer-auth/pages";
import { StoreFrame } from "@/components/store/StoreFrame";
import { AccountBody } from "@/components/store/StorePage";

export default function Page() {
  return (
    <StoreFrame main={false}>
      <AccountBody>
        <CustomerPasswordPage />
      </AccountBody>
    </StoreFrame>
  );
}
