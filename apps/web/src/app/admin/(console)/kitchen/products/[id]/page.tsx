import { redirect } from "next/navigation";
import { productPath } from "@/lib/admin/product-paths";

/** Moved to /products/<id> (ADR-093): old links still arrive. */
export default async function MovedPage({ params }: PageProps<"/admin/kitchen/products/[id]">) {
  redirect(productPath((await params).id, "kitchen"));
}
