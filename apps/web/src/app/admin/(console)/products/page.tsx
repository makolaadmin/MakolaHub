import type { Metadata } from "next";
import { Eye } from "lucide-react";
import { FlashOnce } from "@/components/admin/AdminFlash";
import { AdminShell } from "@/components/admin/AdminShell";
import { ExportProductsButton } from "@/components/admin/ExportProductsButton";
import { ImportProductsButton, NewProductButton } from "@/components/admin/NewProductButton";
import { ProductsTable } from "@/components/admin/ProductsTable";
import { getAccess, listAdminCategories, listProducts } from "@/lib/admin/catalogue";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Products · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Admin → Catalogue → Products (M2.2, M5.1): the Kitchen's and the Store's in one list
 * (ADR-093). A product both sell has a row for each: its price and status are each one's own.
 */
export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "catalogue.view" });
  const scopes = await divisionScopes(instances, "catalogue.view");
  const sides = await Promise.all(
    scopes.map(async ({ code, id }) => {
      const [products, categories, access] = await Promise.all([
        listProducts(context.client, id),
        listAdminCategories(context.client, id),
        getAccess(context.client, id),
      ]);
      return { code, products, categories, access };
    }),
  );
  const { q, saved, created, photo } = await searchParams;
  // The editor returns here after a save; confirm it by name.
  const savedId = [created, saved].find((id) => typeof id === "string" && UUID.test(id));
  const savedName = savedId ? sides.flatMap((s) => s.products).find((p) => p.offeringId === savedId)?.name : undefined;
  // As the All filter counts them: archived products are not on the menu.
  const counted = sides.map((side, index) => {
    const listed = side.products.filter((p) => p.status !== "archived").length;
    const noun = index > 0 ? "" : listed === 1 ? " product" : " products";
    return `${listed}${noun} ${DIVISION_WORDS[side.code].place}`;
  });
  const editable = sides.filter((s) => s.access.canEdit).map((s) => s.code);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <header className={styles.productsHead}>
          <div>
            <h1 className={styles.productsTitle}>Products</h1>
            <p className={styles.productsCount}>{counted.join(", ")}</p>
          </div>
          {editable.length ? (
            <div className={styles.headActions}>
              {editable.includes("store") ? <ImportProductsButton divisions={sides.map((s) => s.code)} /> : null}
              <ExportProductsButton />
              <NewProductButton editable={editable} divisions={sides.map((s) => s.code)} />
            </div>
          ) : (
            // Staff without catalogue.edit see why there is no New product button.
            <div className={styles.headActions}>
              <ExportProductsButton />
              <span className={styles.viewOnly} title="Only a manager can add or edit products.">
                <Eye aria-hidden="true" />
                View only
              </span>
            </div>
          )}
        </header>
        {savedName ? (
          photo === "failed" ? (
            <FlashOnce
              message={`“${savedName}” was saved, but not its photo. Open it and add the photo again.`}
              tone="bad"
            />
          ) : (
            <FlashOnce message={created ? `“${savedName}” was created.` : `“${savedName}” was saved.`} />
          )
        ) : null}
        <ProductsTable sides={sides} initialQuery={typeof q === "string" ? q.slice(0, 80) : ""} />
      </div>
    </AdminShell>
  );
}
