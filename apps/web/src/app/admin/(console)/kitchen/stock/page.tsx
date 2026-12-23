import { redirect } from "next/navigation";
import { stockPath } from "@/lib/admin/stock";

/** Both divisions' stock is one list since ADR-093: old links still arrive, on this division's. */
export default function MovedPage() {
  redirect(stockPath("kitchen"));
}
