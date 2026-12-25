import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { CategoriesManager } from "@/components/admin/CategoriesManager";
import { getAccess } from "@/lib/admin/catalogue";
import { listCategoryRows } from "@/lib/admin/categories";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Categories · Makola Admin" };

/** Categories (ADR-068): the Kitchen menu's and the Store's in one list, in the products page's frame (ADR-093). */
export default async function CategoriesPage() {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "catalogue.view" });
  const scopes = await divisionScopes(instances, "catalogue.view");
  const sides = await Promise.all(
    scopes.map(async ({ code, id }) => {
      const [categories, access] = await Promise.all([
        listCategoryRows(context.client, id),
        getAccess(context.client, id),
      ]);
      return { code, categories, access };
    }),
  );
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <CategoriesManager sides={sides} />
      </div>
    </AdminShell>
  );
}
