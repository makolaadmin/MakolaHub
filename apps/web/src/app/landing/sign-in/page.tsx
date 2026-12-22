import type { Metadata } from "next";
import { CustomerSignInPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../_components/AccountFrame";

export const metadata: Metadata = { title: "Sign in · Makola Marketplace", robots: { index: false } };

export default function Page(props: PageProps<"/landing/sign-in">) {
  return (
    <AccountFrame>
      <CustomerSignInPage searchParams={props.searchParams} />
    </AccountFrame>
  );
}
