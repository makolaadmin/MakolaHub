import { redirect } from "next/navigation";
import { adminHome } from "@/components/admin/admin-nav";
import { productsPath } from "@/lib/admin/product-paths";
import { getMyPermissions, requireWorkspace } from "@/lib/auth/staff";

/** Workspace admin.store (SECURITY §12.2): Products, or the first page the caller may open (ADR-082). */
export default async function Page() {
  await requireWorkspace("admin.store");
  const mine = await getMyPermissions();
  redirect(mine.store?.includes("catalogue.view") ? productsPath("store") : adminHome(["admin.store"], "store", mine));
}
