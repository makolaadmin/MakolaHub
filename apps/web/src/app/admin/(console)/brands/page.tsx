import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { BrandsManager } from "@/components/admin/BrandsManager";
import { listBrandRows } from "@/lib/admin/brands";
import { getAccess } from "@/lib/admin/catalogue";
import { divisionScopes } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Brands · Makola Admin" };

/** Brands (ADR-150): the makers of the Store's groceries, in the products page's frame. */
export default async function BrandsPage() {
  const { context, instances } = await requireWorkspace("admin.store", { permission: "catalogue.view" });
  const store = (await divisionScopes(instances, "catalogue.view")).find((s) => s.code === "store");
  if (!store) forbidden();
  const [brands, access] = await Promise.all([
    listBrandRows(context.client, store.id),
    getAccess(context.client, store.id),
  ]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <BrandsManager brands={brands} access={access} />
      </div>
    </AdminShell>
  );
}
