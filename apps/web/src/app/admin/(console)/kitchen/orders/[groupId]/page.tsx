import { redirect } from "next/navigation";

/** An order's page has one address since ADR-093: old links still arrive. */
export default async function MovedPage({ params }: PageProps<"/admin/kitchen/orders/[groupId]">) {
  redirect(`/orders/${encodeURIComponent((await params).groupId)}`);
}
