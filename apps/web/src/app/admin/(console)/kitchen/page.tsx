import { redirect } from "next/navigation";
import { adminHome } from "@/components/admin/admin-nav";
import { productsPath } from "@/lib/admin/product-paths";
import { getMyPermissions, requireWorkspace } from "@/lib/auth/staff";

/** Workspace admin.kitchen (SECURITY §12.2): Products, or the first page the caller may open (ADR-082). */
export default async function Page() {
  await requireWorkspace("admin.kitchen");
  const mine = await getMyPermissions();
  redirect(
    mine.kitchen?.includes("catalogue.view") ? productsPath("kitchen") : adminHome(["admin.kitchen"], "kitchen", mine),
  );
}
