import type { DivisionCode } from "@makola/config";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { getAccess, getProduct, listAdminCategories, listTaxCategories } from "@/lib/admin/catalogue";
import { listOfferingGroupIds, listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function EditProductPage({
  division,
  params,
}: {
  division: DivisionCode;
  params: Promise<{ id: string }>;
}) {
  const { context, instances } = await requireWorkspace(`admin.${division}`, { permission: "catalogue.view" });
  const divisionId = instances[0]!.division_id!;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [product, categories, taxCategories, access, optionGroups, attached] = await Promise.all([
    getProduct(context.client, divisionId, id),
    listAdminCategories(context.client, divisionId),
    listTaxCategories(context.client),
    getAccess(context.client, divisionId),
    listOptionGroups(context.client, divisionId),
    listOfferingGroupIds(context.client, id),
  ]);
  // Not found also for the other division's product: each opens in its own section.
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
