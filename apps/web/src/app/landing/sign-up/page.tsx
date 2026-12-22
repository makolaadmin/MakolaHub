import type { Metadata } from "next";
import { CustomerSignUpPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../_components/AccountFrame";

export const metadata: Metadata = { title: "Create your account · Makola Marketplace", robots: { index: false } };

export default function Page() {
  return (
    <AccountFrame>
      <CustomerSignUpPage />
    </AccountFrame>
  );
}
