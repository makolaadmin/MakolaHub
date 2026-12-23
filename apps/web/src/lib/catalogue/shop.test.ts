import { describe, expect, it } from "vitest";
import { SECTIONS_FROM, shopSections, variantLabel } from "./shop";

const categories = [
  { id: "rice", name: "Rice" },
  { id: "snacks", name: "Snacks" },
  { id: "empty", name: "Empty" },
];
const items = (count: number, ...categoryIds: string[]) =>
  Array.from({ length: count }, (_, i) => ({ id: `${categoryIds.join("+")}-${i}`, categoryIds }));

describe("shopSections", () => {
  it("keeps one grid while the shop is small", () => {
    expect(shopSections(items(SECTIONS_FROM - 1, "rice"), categories, 6)).toBeNull();
  });

  it("shows a pick from each category that has products, with its full count", () => {
    const sections = shopSections([...items(20, "rice"), ...items(5, "snacks")], categories, 6)!;
    expect(sections.map((s) => [s.name, s.items.length, s.total])).toEqual([
      ["Rice", 6, 20],
      ["Snacks", 5, 5],
    ]);
  });

  it("gathers products without a visible category last, so none disappears", () => {
    const sections = shopSections([...items(2, "gone"), ...items(3), ...items(22, "rice")], categories, 6)!;
    expect(sections.at(-1)).toMatchObject({ id: null, name: "More", total: 5 });
  });

  it("lists a product under each of its categories", () => {
    const sections = shopSections(items(25, "rice", "snacks"), categories, 6)!;
    expect(sections.map((s) => s.total)).toEqual([25, 25]);
  });
});

describe("variantLabel", () => {
  const item = (division: "kitchen" | "store", ...names: string[]) => ({
    division,
    variants: names.map((name) => ({ variantId: name, name })),
  });
  it("names the choice when there is one to make", () => {
    expect(variantLabel(item("kitchen", "Regular", "Large"), "Regular")).toBe("Regular");
  });
  it("names a grocery item's only pack, but not a dish's only size", () => {
    expect(variantLabel(item("store", "5 lb bag"), "5 lb bag")).toBe("5 lb bag");
    expect(variantLabel(item("store", "Regular"), "Regular")).toBeNull();
    expect(variantLabel(item("kitchen", "Bowl"), "Bowl")).toBeNull();
  });
});
