import { notFound, redirect } from "next/navigation";
import { historyTab, stockHistoryPath } from "@/lib/admin/stock";

/** Receiving, Adjustments and Stock counts are kinds of the stock history since ADR-092: old links still arrive. */
export default async function MovedPage({ params }: PageProps<"/admin/kitchen/stock/[kind]">) {
  const { kind } = await params;
  if (historyTab(kind).slug !== kind) notFound();
  redirect(stockHistoryPath("kitchen", kind));
}
