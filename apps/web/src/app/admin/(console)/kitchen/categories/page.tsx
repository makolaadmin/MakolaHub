import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { CategoriesManager } from "@/components/admin/CategoriesManager";
import { getAccess } from "@/lib/admin/catalogue";
import { listCategoryRows } from "@/lib/admin/categories";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Categories · Makola Admin" };

/** Categories (ADR-068): the Kitchen menu's sections, in the products page's frame. */
export default async function CategoriesPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]!.division_id!;
  const [categories, access] = await Promise.all([
    listCategoryRows(context.client, divisionId),
    getAccess(context.client, divisionId),
  ]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <CategoriesManager categories={categories} access={access} />
      </div>
    </AdminShell>
  );
}
