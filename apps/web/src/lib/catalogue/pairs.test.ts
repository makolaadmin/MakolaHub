import { describe, expect, it } from "vitest";
import type { CatalogueItem, CatalogueVariant, ModifierGroup } from "./catalogue";
import { pairsFor } from "./pairs";

const size = (id: string, over: Partial<CatalogueVariant> = {}): CatalogueVariant => ({
  variantId: `v-${id}`,
  name: "Regular",
  priceCents: 1099,
  compareAtCents: null,
  offerLabel: null,
  offerCents: 0,
  soldBy: "unit",
  unit: "each",
  isDefault: true,
  isAvailable: true,
  left: null,
  imageUrl: null,
  ...over,
});

const dish = (
  id: string,
  category: string,
  over: Partial<CatalogueItem> = {},
  variants: CatalogueVariant[] = [size(id)],
): CatalogueItem => ({
  offeringId: id,
  productId: `p-${id}`,
  division: "kitchen",
  slug: id,
  name: id,
  description: null,
  imageUrl: `https://img/${id}.webp`,
  imageAlt: id,
  gallery: [],
  brand: null,
  isFeatured: false,
  sortOrder: 0,
  categoryIds: [category],
  variants,
  orderableOnline: true,
  fromPriceCents: 1099,
  fromWasCents: null,
  offerLabel: null,
  ...over,
});

const extras: ModifierGroup = { id: "g", name: "Extras", minSelect: 0, maxSelect: 2, options: [] };
const ids = (items: CatalogueItem[]) => items.map((i) => i.offeringId);

describe("Goes well with", () => {
  const rice = dish("fried-rice", "rice");

  it("offers nothing for a dish with a choice to make", () => {
    const menu = [rice, dish("suya", "grills")];
    expect(pairsFor(rice, menu, { "fried-rice": [extras] })).toEqual([]);
    const sized = dish("jollof", "rice", {}, [size("a"), size("b", { isDefault: false })]);
    expect(pairsFor(sized, [sized, dish("suya", "grills")], {})).toEqual([]);
  });

  it("offers only other one-tap dishes that are not sold out", () => {
    const menu = [
      rice,
      dish("suya", "grills"),
      dish("stew", "grills", {}, [size("stew", { isAvailable: false })]),
      dish("waakye", "rice"),
      dish("platter", "grills"),
      dish("goat", "grills", { orderableOnline: false }),
    ];
    expect(ids(pairsFor(rice, menu, { platter: [extras] }))).toEqual(["suya", "waakye"]);
  });

  it("puts other categories first, then photos, then popular, then menu order, at most three", () => {
    const menu = [
      rice,
      dish("coconut-rice", "rice", { isFeatured: true }),
      dish("water", "drinks", { imageUrl: null }),
      dish("stew", "grills"),
      dish("suya", "grills", { isFeatured: true }),
      dish("sobolo", "drinks"),
    ];
    expect(ids(pairsFor(rice, menu, {}))).toEqual(["suya", "stew", "sobolo"]);
  });
});
