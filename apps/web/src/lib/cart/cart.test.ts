import { describe, expect, it, vi } from "vitest";
import type { CatalogueVariant, ModifierGroup } from "@/lib/catalogue/catalogue";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/catalogue/catalogue", () => ({ getModifierGroups: vi.fn(), getOfferings: vi.fn() }));
// The app alias is not resolved under Vitest; these checks need none of them.
vi.mock("@/lib/catalogue/paths", () => ({ DIVISION_LABEL: {}, productUrl: vi.fn() }));
vi.mock("@/lib/catalogue/pieces", () => ({ countedSize: vi.fn() }));
vi.mock("@/lib/catalogue/pricing", () => ({ nowCents: vi.fn() }));
vi.mock("@/lib/catalogue/shop", () => ({ variantLabel: vi.fn() }));

const { checkModifiers, lineProblem } = await import("./cart");

const sauce: ModifierGroup = {
  id: "g1",
  name: "Sauce",
  minSelect: 1,
  maxSelect: 1,
  options: [
    { id: "o1", name: "Pepper", priceDeltaCents: 0, isDefault: true, isAvailable: true },
    { id: "o2", name: "Fish", priceDeltaCents: 200, isDefault: false, isAvailable: false },
  ],
};

const variant = (over: Partial<CatalogueVariant> = {}): CatalogueVariant => ({
  variantId: "v1",
  name: "Regular",
  priceCents: 1000,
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

describe("checkModifiers", () => {
  it("accepts an available option within the group's limits", () => {
    expect(checkModifiers(["o1"], [sauce])).toBeNull();
  });
  it("refuses an option staff switched off, naming it (MAK-007)", () => {
    expect(checkModifiers(["o2"], [sauce])).toBe("Fish is sold out.");
  });
  it("refuses an option that is not one of the item's", () => {
    expect(checkModifiers(["zz"], [sauce])).toBe("That choice is not available.");
  });
  it("still asks for a required choice", () => {
    expect(checkModifiers([], [sauce])).toBe("Choose sauce.");
  });
});

describe("lineProblem", () => {
  const line = { variantId: "v1", modifierIds: ["o1"] };
  it("is null for a line that can be ordered", () => {
    expect(lineProblem(line, { variants: [variant()] }, [sauce])).toBeNull();
  });
  it("names why a line cannot be ordered", () => {
    expect(lineProblem(line, undefined, [sauce])).toBe("Not available online right now.");
    expect(lineProblem({ ...line, variantId: "v9" }, { variants: [variant()] }, [sauce])).toBe(
      "This option is no longer sold.",
    );
    expect(lineProblem(line, { variants: [variant({ isAvailable: false })] }, [sauce])).toBe("Sold out.");
    expect(lineProblem(line, { variants: [variant({ soldBy: "weight" })] }, [sauce])).toBe(
      "Sold by weight in store only.",
    );
    expect(lineProblem({ ...line, modifierIds: ["o2"] }, { variants: [variant()] }, [sauce])).toBe("Fish is sold out.");
  });
});
