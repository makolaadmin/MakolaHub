import type { Metadata } from "next";
import { CustomerPasswordPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../../_components/AccountFrame";

export const metadata: Metadata = { title: "Choose a new password · Makola Marketplace", robots: { index: false } };

export default function Page() {
  return (
    <AccountFrame>
      <CustomerPasswordPage />
    </AccountFrame>
  );
}
