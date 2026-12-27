import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { listBrandNames } from "@/lib/admin/brands";
import {
  getAccess,
  getOtherSide,
  getProduct,
  getProductDivisionId,
  listAdminCategories,
  listTaxCategories,
} from "@/lib/admin/catalogue";
import { showOf } from "@/lib/admin/division";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "@/lib/admin/division-server";
import { listOfferingGroupIds, listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Product · Makola Admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One division's product: the Kitchen's or the Store's, whichever it is (ADR-093). */
export default async function EditProductPage({ params, searchParams }: PageProps<"/admin/products/[id]">) {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "catalogue.view" });
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [scopes, soldBy] = await Promise.all([
    divisionScopes(instances, "catalogue.view"),
    getProductDivisionId(context.client, id),
  ]);
  // Not found also for a division the caller does not work in: an active product is public to read.
  const scope = scopes.find((s) => s.id === soldBy);
  if (!scope) notFound();
  const [product, categories, brands, taxCategories, access, optionGroups, attached] = await Promise.all([
    getProduct(context.client, scope.id, id),
    listAdminCategories(context.client, scope.id),
    scope.code === "store" ? listBrandNames(context.client, scope.id) : [],
    listTaxCategories(context.client),
    getAccess(context.client, scope.id),
    listOptionGroups(context.client, scope.id),
    listOfferingGroupIds(context.client, id),
  ]);
  if (!product) notFound();
  // Sold by the other division too: whoever prices both gives a new size its price in each (ADR-100).
  const other = await getOtherSide(context.client, product.productId, scope.id);
  const otherScope = other ? scopes.find((s) => s.id === other.divisionId) : undefined;
  const otherAccess = otherScope ? await getAccess(context.client, otherScope.id) : null;
  const alsoIn =
    other && otherScope && otherAccess?.canEdit && otherAccess.canPrice
      ? { division: otherScope.code, prices: other.prices }
      : null;
  const divisions = scopes.map((s) => s.code);
  return (
    <AdminShell context={context} canvas>
      <ProductEditor
        key={product.updatedAt}
        division={scope.code}
        divisions={divisions}
        show={showOf((await searchParams).show, divisions)}
        product={product}
        alsoIn={alsoIn}
        categories={categories}
        brands={brands}
        taxCategories={taxCategories}
        defaultTaxId={product.taxCategoryId}
        access={access}
        optionGroups={optionGroups}
        attachedGroupIds={attached}
      />
    </AdminShell>
  );
}
