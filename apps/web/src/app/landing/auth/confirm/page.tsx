import type { Metadata } from "next";
import { CustomerConfirmPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../../_components/AccountFrame";

// The URL carries a one-time token hash: keep it out of search indexes and referrers.
export const metadata: Metadata = {
  title: "Makola Marketplace",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Page(props: PageProps<"/landing/auth/confirm">) {
  return (
    <AccountFrame>
      <CustomerConfirmPage searchParams={props.searchParams} />
    </AccountFrame>
  );
}
