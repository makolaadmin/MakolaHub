import { redirect } from "next/navigation";
import { newProductPath } from "@/lib/admin/product-paths";

/** Moved to /products/new (ADR-093): old links still arrive. */
export default function MovedPage() {
  redirect(newProductPath("kitchen", "kitchen"));
}
