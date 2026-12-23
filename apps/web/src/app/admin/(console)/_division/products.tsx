import type { DivisionCode } from "@makola/config";
import { Eye } from "lucide-react";
import { FlashOnce } from "@/components/admin/AdminFlash";
import { AdminShell } from "@/components/admin/AdminShell";
import { NewProductButton } from "@/components/admin/NewProductButton";
import { ProductsTable } from "@/components/admin/ProductsTable";
import { getAccess, listAdminCategories, listProducts } from "@/lib/admin/catalogue";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function ProductsPage({
  division,
  searchParams,
}: {
  division: DivisionCode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace(`admin.${division}`, { permission: "catalogue.view" });
  const divisionId = instances[0]!.division_id!;
  const [products, categories, access] = await Promise.all([
    listProducts(context.client, divisionId),
    listAdminCategories(context.client, divisionId),
    getAccess(context.client, divisionId),
  ]);
  const { q, saved, created } = await searchParams;
  // The editor returns here after a save; confirm it by name.
  const savedId = [created, saved].find((id) => typeof id === "string" && UUID.test(id));
  const savedName = savedId ? products.find((p) => p.offeringId === savedId)?.name : undefined;
  // As the All filter counts them: archived products are not on the menu.
  const listed = products.filter((p) => p.status !== "archived").length;
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Products</h1>
            <p className={styles.productsCount}>
              {listed} {listed === 1 ? "product" : "products"} {DIVISION_WORDS[division].place}
            </p>
          </div>
          {access.canEdit ? (
            <NewProductButton />
          ) : (
            // Staff without catalogue.edit see why there is no New product button.
            <span className={styles.viewOnly} title="Only a manager can add or edit products.">
              <Eye aria-hidden="true" />
              View only
            </span>
          )}
        </header>
        {savedName ? (
          <FlashOnce message={created ? `“${savedName}” was created.` : `“${savedName}” was saved.`} />
        ) : null}
        <ProductsTable
          products={products}
          categories={categories}
          access={access}
          initialQuery={typeof q === "string" ? q.slice(0, 80) : ""}
        />
      </div>
    </AdminShell>
  );
}
