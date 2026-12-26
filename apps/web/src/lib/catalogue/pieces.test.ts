import { describe, expect, it } from "vitest";
import { amountWords, countedSize, sizeWithPieces, unbracketed } from "./pieces";

describe("pieces", () => {
  it.each([
    [1, "Plate", 2, "1 Plate (2 pcs)"],
    [2, "Plate", 2, "2 Plates = 4 pcs"],
    [3, "8 Pieces", 8, "3 × 8 Pieces = 24 pcs"],
    [1, "8 Pieces", 8, "1 × 8 Pieces"],
    [2, "Party Box", 12, "2 Party Boxes = 24 pcs"],
    [2, "Large", 4, "2 Large = 8 pcs"],
    [1, "Regular", 2, "1 order (2 pcs)"],
    [2, "Regular", 2, "2 orders = 4 pcs"],
    [2, null, 2, "2 orders = 4 pcs"],
  ])("%s of %s with %s pieces", (quantity, size, pieces, words) => {
    expect(countedSize(quantity, size, pieces)).toBe(words);
  });

  it("says nothing when a size is not counted, or holds one", () => {
    expect(countedSize(2, "Large Pan", null)).toBeNull();
    expect(countedSize(2, "Large Pan", undefined)).toBeNull();
    expect(countedSize(2, "Single", 1)).toBeNull();
  });

  it("puts a plural only on what is counted", () => {
    expect(amountWords(2, "Large Pan")).toBe("2 Large Pans");
    expect(amountWords(1, "Large Pan")).toBe("1 Large Pan");
    expect(amountWords(2, "Large")).toBe("2 Large");
    expect(amountWords(2, "Regular")).toBe("2 Regular");
    expect(amountWords(2, "Per lb")).toBe("2 Per lb");
    expect(amountWords(1.5, null)).toBe("1.5");
  });

  it("names a size to choose with the pieces in one", () => {
    expect(sizeWithPieces("Plate", 2)).toBe("Plate (2 pcs)");
    expect(sizeWithPieces("8 Pieces", 8)).toBe("8 Pieces");
    expect(sizeWithPieces("Large Pan", null)).toBe("Large Pan");
  });

  it("keeps brackets out of brackets", () => {
    expect(unbracketed("1 Plate (2 pcs)")).toBe("1 Plate, 2 pcs");
    expect(unbracketed("2 Plates = 4 pcs")).toBe("2 Plates = 4 pcs");
  });
});
