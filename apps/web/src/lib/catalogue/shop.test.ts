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
  it("says the pieces of a size counted in pieces (ADR-146)", () => {
    const counted = (...names: string[]) => ({
      division: "kitchen" as const,
      variants: names.map((name) => ({ variantId: name, name, pieces: 2 })),
    });
    expect(variantLabel(counted("Plate", "Tray"), "Plate")).toBe("Plate (2 pcs)");
    expect(variantLabel(counted("Plate"), "Plate")).toBe("Plate (2 pcs)");
    expect(variantLabel(counted("Regular"), "Regular")).toBe("2 pcs");
  });
});
