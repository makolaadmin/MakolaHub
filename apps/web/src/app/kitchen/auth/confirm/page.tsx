import type { Metadata } from "next";
import { CustomerConfirmPage } from "@/components/customer-auth/pages";
import { KitchenShell } from "@/components/kitchen/KitchenShell";

// The URL carries a one-time token hash: keep it out of search indexes and referrers.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page(props: PageProps<"/kitchen/auth/confirm">) {
  return (
    <KitchenShell selected="account">
      <CustomerConfirmPage searchParams={props.searchParams} />
    </KitchenShell>
  );
}
