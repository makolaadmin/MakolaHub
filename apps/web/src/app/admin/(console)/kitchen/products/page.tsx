import { redirect } from "next/navigation";
import { productsPath } from "@/lib/admin/product-paths";

/** Both divisions' products are one list since ADR-093: old links still arrive, on this division's. */
export default async function MovedPage({ searchParams }: PageProps<"/admin/kitchen/products">) {
  const { q } = await searchParams;
  redirect(productsPath("kitchen", { q: typeof q === "string" ? q : undefined }));
}
