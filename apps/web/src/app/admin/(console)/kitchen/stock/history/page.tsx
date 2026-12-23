import { redirect } from "next/navigation";
import { stockHistoryPath } from "@/lib/admin/stock";

/** One Stock history for both divisions since ADR-093; the kind of change was `?show=` here. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/stock/history">) {
  redirect(stockHistoryPath("kitchen", String((await searchParams).show ?? "all")));
}
