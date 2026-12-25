import { CustomerSignInPage } from "@/components/customer-auth/pages";
import { StoreFrame } from "@/components/store/StoreFrame";
import { AccountBody } from "@/components/store/StorePage";

export default function Page(props: PageProps<"/store/sign-in">) {
  return (
    <StoreFrame main={false}>
      <AccountBody>
        <CustomerSignInPage searchParams={props.searchParams} />
      </AccountBody>
    </StoreFrame>
  );
}
