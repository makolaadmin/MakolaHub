import type { Metadata } from "next";
import { CustomerAccountPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../_components/AccountFrame";

export const metadata: Metadata = { title: "Your account · Makola Marketplace", robots: { index: false } };

export default function Page(props: PageProps<"/landing/account">) {
  return (
    <AccountFrame>
      <CustomerAccountPage searchParams={props.searchParams} />
    </AccountFrame>
  );
}
