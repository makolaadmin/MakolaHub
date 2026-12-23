import { redirect } from "next/navigation";
import { reportsPath } from "@/lib/admin/reports";

/** One Reports page for both divisions since ADR-093: old links still arrive, on this division's sales. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/reports">) {
  const { range, from, to } = await searchParams;
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  redirect(reportsPath("kitchen", { range: text(range), from: text(from), to: text(to) }));
}
