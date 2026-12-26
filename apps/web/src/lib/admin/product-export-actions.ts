"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { listAdminCategories, listProducts, listTaxCategories } from "./catalogue";
import { staffTimeZone } from "./customers-server";
import { ADMIN_DIVISION_KEYS, divisionScopes } from "./division-server";
import { auditExport, EXPORT_NOT_RECORDED } from "./export-audit";
import { localToday } from "./order-dates";
import { productsCsv } from "./product-export";

export type ExportResult = { ok: true; csv: string; filename: string } | { ok: false; error: string };

/** Products → Export (ADR-126): the products picked in the list, of the divisions the caller may see, as a CSV. */
export async function exportProducts(offeringIds: readonly string[]): Promise<ExportResult> {
  const { context, instances } = await requireWorkspace(ADMIN_DIVISION_KEYS, { permission: "catalogue.view" });
  const picked = new Set(offeringIds);
  try {
    const scopes = await divisionScopes(instances, "catalogue.view");
    const [sides, taxes, timeZone] = await Promise.all([
      Promise.all(
        scopes.map(async ({ code, id }) => {
          const [products, categories] = await Promise.all([
            listProducts(context.client, id),
            listAdminCategories(context.client, id),
          ]);
          return { code, products: products.filter((p) => picked.has(p.offeringId)), categories };
        }),
      ),
      listTaxCategories(context.client),
      staffTimeZone(context.client, instances),
    ]);
    const rows = sides.reduce((n, side) => n + side.products.reduce((m, p) => m + p.variants.length, 0), 0);
    const divisions = sides.map((side) => side.code).join(", ");
    if (!(await auditExport(context.client, "products", rows, { divisions }))) {
      return { ok: false, error: EXPORT_NOT_RECORDED };
    }
    return { ok: true, csv: productsCsv(sides, taxes), filename: `products-${localToday(timeZone)}.csv` };
  } catch {
    return { ok: false, error: "The products could not be exported. Try again." };
  }
}
