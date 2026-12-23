import { redirect } from "next/navigation";

/** Both divisions' promotions are one list since ADR-093: old links still arrive, on the same tab. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/promotions">) {
  const { tab } = await searchParams;
  redirect(typeof tab === "string" ? `/promotions?tab=${encodeURIComponent(tab)}` : "/promotions");
}
