import { describe, expect, it } from "vitest";
import { deletedLine, keptTitle, toDeletedProducts } from "./product-delete";

describe("deleting archived products (ADR-147)", () => {
  const answer = toDeletedProducts({
    deleted: [
      { id: "a", name: "Typo", photos: ["products/a/1.webp", "products/a/2.webp"] },
      { id: "b", name: "Copy", photos: [] },
    ],
    kept: [
      { id: "c", name: "Jollof", why: "ordered" },
      { id: "d", name: "Rice", why: "something_new" },
    ],
  });

  it("reads the answer, with the reasons in plain words", () => {
    expect(answer.deleted.map((d) => d.name)).toEqual(["Typo", "Copy"]);
    expect(answer.kept.map((k) => k.why)).toEqual(["Ordered before", "Something still uses it"]);
    expect(answer.photos).toEqual(["products/a/1.webp", "products/a/2.webp"]);
    expect(toDeletedProducts(null)).toEqual({ deleted: [], kept: [], photos: [] });
  });

  it("says what happened", () => {
    expect(deletedLine(answer.deleted)).toBe("2 products were deleted.");
    expect(deletedLine(answer.deleted.slice(0, 1))).toBe("Typo was deleted.");
    expect(deletedLine([])).toBe("Already deleted.");
    expect(keptTitle(answer)).toBe("2 deleted, 2 kept");
    expect(keptTitle({ deleted: [], kept: answer.kept })).toBe("2 products were kept");
    expect(keptTitle({ deleted: [], kept: answer.kept.slice(0, 1) })).toBe("Jollof was kept");
  });
});
