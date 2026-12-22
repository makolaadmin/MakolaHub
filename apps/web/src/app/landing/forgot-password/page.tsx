import type { Metadata } from "next";
import { CustomerForgotPasswordPage } from "@/components/customer-auth/pages";
import { AccountFrame } from "../_components/AccountFrame";

export const metadata: Metadata = { title: "Reset your password · Makola Marketplace", robots: { index: false } };

export default function Page() {
  return (
    <AccountFrame>
      <CustomerForgotPasswordPage />
    </AccountFrame>
  );
}
