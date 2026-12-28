import { describe, expect, it } from "vitest";
import type { CatalogueItem, CatalogueVariant, ModifierGroup } from "./catalogue";
import { groceryPairs, pairsFor } from "./pairs";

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

describe("Goes well with on a grocery's page", () => {
  const categories = [
    { id: "drinks", slug: "drinks" },
    { id: "snacks", slug: "snacks" },
    { id: "pantry", slug: "pantry" },
    { id: "beauty", slug: "beauty-care" },
    { id: "home", slug: "home-kitchen" },
  ];
  const grocery = (...args: Parameters<typeof dish>) => ({ ...dish(...args), division: "store" as const });
  const sobolo = grocery("sobolo", "drinks");

  it("offers nothing for a product with several packs, even when only one is left", () => {
    const shop = [sobolo, grocery("gari", "pantry")];
    const packs = grocery("rice", "pantry", {}, [size("5 lb"), size("25 lb", { isDefault: false })]);
    expect(groceryPairs(packs, [...shop, packs], categories)).toEqual([]);
    const left = grocery("rice", "pantry", {}, [size("5 lb"), size("25 lb", { isDefault: false, isAvailable: false })]);
    expect(groceryPairs(left, [...shop, left], categories)).toEqual([]);
  });

  it("offers only other categories' products that can be bought online now", () => {
    const shop = [
      sobolo,
      grocery("malt", "drinks"),
      grocery("chin-chin", "snacks"),
      grocery("gari", "pantry", {}, [size("gari", { isAvailable: false })]),
      grocery("goat", "pantry", { orderableOnline: false }),
    ];
    expect(ids(groceryPairs(sobolo, shop, categories))).toEqual(["chin-chin"]);
  });

  it("keeps food and the rest of the shop apart", () => {
    const soap = grocery("soap", "beauty");
    const shop = [sobolo, soap, grocery("bucket", "home"), grocery("gari", "pantry")];
    expect(ids(groceryPairs(sobolo, shop, categories))).toEqual(["gari"]);
    expect(ids(groceryPairs(soap, shop, categories))).toEqual(["bucket"]);
  });

  it("takes one from each category before a second, at most three", () => {
    const shop = [sobolo, ...["a", "b", "c", "d"].map((id) => grocery(id, "snacks")), grocery("gari", "pantry")];
    const pairs = groceryPairs(sobolo, shop, categories);
    expect(pairs).toHaveLength(3);
    expect(
      pairs
        .slice(0, 2)
        .map((i) => i.categoryIds[0])
        .sort(),
    ).toEqual(["pantry", "snacks"]);
    expect(ids(groceryPairs(sobolo, [...shop].reverse(), categories))).toEqual(ids(pairs));
  });

  it("puts a photo and one pack first, and leaves out what the page already shows", () => {
    const shop = [
      sobolo,
      grocery("plain", "pantry", { imageUrl: null }),
      grocery("cashews", "nuts", {}, [size("x"), size("y", { isDefault: false })]),
      grocery("chin-chin", "snacks"),
    ];
    expect(ids(groceryPairs(sobolo, shop, categories))).toEqual(["chin-chin", "cashews", "plain"]);
    expect(ids(groceryPairs(sobolo, shop, categories, [shop[3]!]))).toEqual(["cashews", "plain"]);
  });
});
