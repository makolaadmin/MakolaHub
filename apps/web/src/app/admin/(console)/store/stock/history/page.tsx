import { redirect } from "next/navigation";
import { stockHistoryPath } from "@/lib/admin/stock";

/** One Stock history for both divisions since ADR-093; the kind of change was `?show=` here. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/store/stock/history">) {
  redirect(stockHistoryPath("store", String((await searchParams).show ?? "all")));
}
