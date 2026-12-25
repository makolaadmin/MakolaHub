import { redirect } from "next/navigation";
import { showOf } from "@/lib/admin/division";
import { stockHistoryPath } from "@/lib/admin/stock";

/** The history opens over the Stock list since ADR-112: old links still arrive, on their kind of change. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/stock/history">) {
  const { show, kind } = await searchParams;
  redirect(stockHistoryPath(showOf(show, ["kitchen", "store"]), String(kind ?? "all")));
}
