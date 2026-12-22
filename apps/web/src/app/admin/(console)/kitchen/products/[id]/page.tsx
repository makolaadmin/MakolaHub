import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { getAccess, getProduct, listAdminCategories, listTaxCategories } from "@/lib/admin/catalogue";
import { listOfferingGroupIds, listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Product · Makola Admin" };

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditProductPage({ params }: Props) {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]!.division_id!;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [product, categories, taxCategories, access, optionGroups, attached] = await Promise.all([
    getProduct(context.client, id),
    listAdminCategories(context.client, divisionId),
    listTaxCategories(context.client),
    getAccess(context.client, divisionId),
    listOptionGroups(context.client, divisionId),
    listOfferingGroupIds(context.client, id),
  ]);
  // Row-level security already hides other divisions' offerings; this is belt and braces.
  if (!product) notFound();
  return (
    <AdminShell context={context} canvas>
      <ProductEditor
        key={product.updatedAt}
        product={product}
        categories={categories}
        taxCategories={taxCategories}
        defaultTaxId={product.taxCategoryId}
        access={access}
        optionGroups={optionGroups}
        attachedGroupIds={attached}
      />
    </AdminShell>
  );
}
