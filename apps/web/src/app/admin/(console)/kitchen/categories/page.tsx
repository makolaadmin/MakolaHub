import { redirect } from "next/navigation";
import { categoriesPath } from "@/lib/admin/product-paths";

/** Both divisions' categories are one list (ADR-093): old links still arrive, on this division's. */
export default function MovedPage() {
  redirect(categoriesPath("kitchen"));
}
