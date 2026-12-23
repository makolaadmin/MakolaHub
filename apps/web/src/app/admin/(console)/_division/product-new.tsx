import type { DivisionCode } from "@makola/config";
import { forbidden } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { getAccess, listAdminCategories, listTaxCategories } from "@/lib/admin/catalogue";
import { listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

export async function NewProductPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`, { permission: "catalogue.view" });
  const divisionId = instances[0]!.division_id!;
  const [categories, taxCategories, access, optionGroups] = await Promise.all([
    listAdminCategories(context.client, divisionId),
    listTaxCategories(context.client),
    getAccess(context.client, divisionId),
    listOptionGroups(context.client, divisionId),
  ]);
  if (!access.canEdit) forbidden();
  // Most groceries are exempt; soap, plates and the like are set to General merchandise.
  const usualTax = division === "store" ? "grocery_exempt" : "prepared_food";
  const defaultTaxId = taxCategories.find((t) => t.code === usualTax)?.id ?? taxCategories[0]?.id ?? "";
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
