import { redirect } from "next/navigation";
import { stockHistoryPath } from "@/lib/admin/stock";

/** Stock and its history are one page for both divisions (ADR-093, ADR-112); the kind of change was `?show=` here. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/stock/history">) {
  redirect(stockHistoryPath("kitchen", String((await searchParams).show ?? "all")));
}
