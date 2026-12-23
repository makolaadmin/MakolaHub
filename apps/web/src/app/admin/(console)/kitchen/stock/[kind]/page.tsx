import { notFound, redirect } from "next/navigation";
import { historyTab } from "@/lib/admin/stock";

/** Receiving, Adjustments and Stock counts are tabs of Stock history since ADR-092: old links still arrive. */
export default async function MovedPage({ params }: PageProps<"/admin/kitchen/stock/[kind]">) {
  const { kind } = await params;
  const tab = historyTab(kind);
  if (tab.slug !== kind) notFound();
  redirect(`/kitchen/stock/history?show=${tab.slug}`);
}
