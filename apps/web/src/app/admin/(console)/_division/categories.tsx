import type { DivisionCode } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { CategoriesManager } from "@/components/admin/CategoriesManager";
import { getAccess } from "@/lib/admin/catalogue";
import { listCategoryRows } from "@/lib/admin/categories";
import { divisionsForPage } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

/** Categories (ADR-068): the menu's or the Store's sections, in the products page's frame. */
export async function CategoriesPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`, { permission: "catalogue.view" });
  const divisionId = instances[0]!.division_id!;
  const [categories, access, divisions] = await Promise.all([
    listCategoryRows(context.client, divisionId),
    getAccess(context.client, divisionId),
    divisionsForPage("catalogue.view"),
  ]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <CategoriesManager divisions={divisions} categories={categories} access={access} />
      </div>
    </AdminShell>
  );
}
