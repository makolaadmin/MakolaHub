import { describe, expect, it } from "vitest";
import { variantLabel } from "./shop";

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
