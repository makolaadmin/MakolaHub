import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { BarcodesManager, type BarcodeRow } from "@/components/admin/BarcodesManager";
import { getAccess, listProducts } from "@/lib/admin/catalogue";
import { divisionScopes } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Barcodes · Makola Admin" };

/** Barcodes (ADR-153): scan a pack, choose what it is, and go on to the next. */
export default async function BarcodesPage() {
  const { context, instances } = await requireWorkspace("admin.store", { permission: "catalogue.edit" });
  const store = (await divisionScopes(instances, "catalogue.edit")).find((s) => s.code === "store");
  if (!store || !(await getAccess(context.client, store.id)).canEdit) forbidden();
  const products = await listProducts(context.client, store.id);
  const rows: BarcodeRow[] = products
    .filter((p) => p.status !== "archived")
    .flatMap((p) =>
      p.variants.map((v) => ({
        id: v.id,
        offeringId: p.offeringId,
        name: p.name,
        brand: p.brand,
        pack: v.name === "Regular" ? null : v.name,
        imageUrl: v.imageUrl ?? p.imageUrl,
        barcode: v.barcode,
      })),
    );
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <BarcodesManager rows={rows} />
      </div>
    </AdminShell>
  );
}
