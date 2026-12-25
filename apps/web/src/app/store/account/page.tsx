import { CustomerAccountPage } from "@/components/customer-auth/pages";
import { StoreFrame } from "@/components/store/StoreFrame";
import { AccountBody } from "@/components/store/StorePage";

export default function Page(props: PageProps<"/store/account">) {
  return (
    <StoreFrame main={false}>
      <AccountBody>
        <CustomerAccountPage searchParams={props.searchParams} />
      </AccountBody>
    </StoreFrame>
  );
}
