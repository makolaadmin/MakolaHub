import type { Metadata } from "next";
import { CustomerConfirmPage } from "@/components/customer-auth/pages";
import { StoreFrame } from "@/components/store/StoreFrame";
import { AccountBody } from "@/components/store/StorePage";

// The URL carries a one-time token hash: keep it out of search indexes and referrers.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page(props: PageProps<"/store/auth/confirm">) {
  return (
    <StoreFrame main={false}>
      <AccountBody>
        <CustomerConfirmPage searchParams={props.searchParams} />
      </AccountBody>
    </StoreFrame>
  );
}
