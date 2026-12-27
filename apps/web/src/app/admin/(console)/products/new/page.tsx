import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { listBrandNames } from "@/lib/admin/brands";
import { getAccess, listAdminCategories, listTaxCategories } from "@/lib/admin/catalogue";
import { isDivision, showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "New product · Makola Admin" };

/** `?for=` says whose product it is; without it, the first division the caller may add to (ADR-093). */
export default async function NewProductPage({ searchParams }: PageProps<"/admin/products/new">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "catalogue.view" });
  const [scopes, query] = await Promise.all([divisionScopes(instances, "catalogue.view"), searchParams]);
  const rights = await Promise.all(
    scopes.map(async (scope) => ({ ...scope, access: await getAccess(context.client, scope.id) })),
  );
  const scope = rights.find((s) => s.access.canEdit && (!isDivision(query.for) || s.code === query.for));
  if (!scope) forbidden();
  const [categories, brands, taxCategories, optionGroups] = await Promise.all([
    listAdminCategories(context.client, scope.id),
    scope.code === "store" ? listBrandNames(context.client, scope.id) : [],
    listTaxCategories(context.client),
    listOptionGroups(context.client, scope.id),
  ]);
  // Most groceries are exempt; soap, plates and the like are set to General merchandise.
  const usualTax = scope.code === "store" ? "grocery_exempt" : "prepared_food";
  const defaultTaxId = taxCategories.find((t) => t.code === usualTax)?.id ?? taxCategories[0]?.id ?? "";
  const divisions = scopes.map((s) => s.code);
  return (
    <AdminShell context={context} canvas>
      <ProductEditor
        division={scope.code}
        divisions={divisions}
        show={showOf(query.show, divisions)}
        product={null}
        categories={categories}
        brands={brands}
        taxCategories={taxCategories}
        defaultTaxId={defaultTaxId}
        access={scope.access}
        optionGroups={optionGroups}
        attachedGroupIds={[]}
      />
    </AdminShell>
  );
}
