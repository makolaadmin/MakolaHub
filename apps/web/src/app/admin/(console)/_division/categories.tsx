import type { DivisionCode } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { CategoriesManager } from "@/components/admin/CategoriesManager";
import { getAccess } from "@/lib/admin/catalogue";
import { listCategoryRows } from "@/lib/admin/categories";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

/** Categories (ADR-068): the menu's or the Store's sections, in the products page's frame. */
export async function CategoriesPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`, { permission: "catalogue.view" });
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
