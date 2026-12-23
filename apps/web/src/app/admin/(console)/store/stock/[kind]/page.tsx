import { notFound, redirect } from "next/navigation";
import { historyTab } from "@/lib/admin/stock";

/** Receiving, Adjustments and Stock counts are tabs of Stock history since ADR-092: old links still arrive. */
export default async function MovedPage({ params }: PageProps<"/admin/store/stock/[kind]">) {
  const { kind } = await params;
  const tab = historyTab(kind);
  if (tab.slug !== kind) notFound();
  redirect(`/store/stock/history?show=${tab.slug}`);
}
