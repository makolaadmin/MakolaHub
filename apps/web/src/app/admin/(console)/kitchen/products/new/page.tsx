import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { getAccess, listAdminCategories, listTaxCategories } from "@/lib/admin/catalogue";
import { listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "New product · Makola Admin" };

export default async function NewProductPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]!.division_id!;
  const [categories, taxCategories, access, optionGroups] = await Promise.all([
    listAdminCategories(context.client, divisionId),
    listTaxCategories(context.client),
    getAccess(context.client, divisionId),
    listOptionGroups(context.client, divisionId),
  ]);
  if (!access.canEdit) forbidden();
  const defaultTaxId = taxCategories.find((t) => t.code === "prepared_food")?.id ?? taxCategories[0]?.id ?? "";
  return (
    <AdminShell context={context} canvas>
      <ProductEditor
        product={null}
        categories={categories}
        taxCategories={taxCategories}
        defaultTaxId={defaultTaxId}
        access={access}
        optionGroups={optionGroups}
        attachedGroupIds={[]}
      />
    </AdminShell>
  );
}
