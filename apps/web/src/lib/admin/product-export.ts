import type { DivisionCode } from "@makola/config";
import type { AdminCategory, AdminProduct, OfferingStatus, TaxCategory } from "./catalogue";
import { DIVISION_WORDS } from "./division";
import { toCsv } from "./reports";

/**
 * Products → Export (ADR-126): one line for each size a division sells, with that division's price
 * (ADR-005: a price always has a division). The columns start as the Import template's do, so a
 * Store sheet can be changed and read back; stock is per outlet and is on Stock → Export.
 */

const STATUS: Record<OfferingStatus, string> = {
  active: "Active",
  hidden: "Hidden",
  draft: "Draft",
  archived: "Archived",
};

export interface ExportSide {
  readonly code: DivisionCode;
  readonly products: readonly AdminProduct[];
  readonly categories: readonly AdminCategory[];
}

const yes = (value: boolean) => (value ? "Yes" : "No");
const dollars = (cents: number | null) => (cents === null ? null : cents / 100);

export function productsCsv(sides: readonly ExportSide[], taxes: readonly TaxCategory[]): string {
  const tax = new Map(taxes.map((t) => [t.id, t.name]));
  const head = [
    "Name",
    "Brand",
    "Pack",
    "Price",
    "Barcode",
    "SKU",
    "Category",
    "Tax",
    "Description",
    "Division",
    "Status",
    "Sold by",
    "Online",
    "Till",
    "SNAP",
  ];
  const lines = sides.flatMap((side) => {
    const category = new Map(side.categories.map((c) => [c.id, c.name]));
    return [...side.products]
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((p) =>
        p.variants.map((v) => [
          p.name,
          p.brand,
          // One size alone is the product itself: no pack name, as the template leaves it.
          p.variants.length > 1 || !v.isDefault ? v.name : null,
          dollars(v.priceCents),
          v.barcode,
          v.sku,
          p.categoryIds
            .map((id) => category.get(id))
            .filter(Boolean)
            .join("; ") || null,
          tax.get(p.taxCategoryId) ?? null,
          p.description,
          DIVISION_WORDS[side.code].name,
          STATUS[p.status],
          v.unit === "each" ? "Each" : `Per ${v.unit}`,
          yes(p.availableOnline),
          yes(p.availablePos),
          side.code === "store" ? yes(p.snapEligible) : null,
        ]),
      );
  });
  return `\uFEFF${toCsv([head, ...lines])}`;
}
