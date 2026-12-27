import { describe, expect, it } from "vitest";
import { byBarcode, isBarcode, isWholeBarcode, sameCode } from "./barcode";

const find = (codes: readonly (string | null)[], scanned: string) => byBarcode(codes, (code) => code, scanned);

describe("byBarcode", () => {
  it("does not mind leading zeros", () => {
    expect(find([null, "0036000291452"], "036000291452")).toBe("0036000291452");
    expect(find(["036000291452"], " 00036000291452 ")).toBe("036000291452");
  });

  it("knows a short UPC and its long form as one, whichever is saved", () => {
    // Each way of leaving out the zeros: the sixth digit is 0 to 2, 3, 4, or 5 to 9.
    for (const [short, long] of [
      ["04252614", "042100005264"],
      ["01234531", "012300000451"],
      ["01234543", "012340000053"],
      ["01234558", "012345000058"],
    ] as const) {
      expect(isWholeBarcode(long), long).toBe(true);
      expect(find([long], short), short).toBe(long);
      expect(find([short], long), long).toBe(short);
    }
  });

  it("reads a code sent without its last digit, or a short one without its first and last", () => {
    expect(find(["036000291452"], "03600029145")).toBe("036000291452");
    expect(find(["4006381333931"], "400638133393")).toBe("4006381333931");
    expect(find(["042100005264"], "425261")).toBe("042100005264");
    expect(find(["042100005264"], "0425261")).toBe("042100005264");
  });

  it("takes the code as it was read before any other reading of it", () => {
    expect(find(["042100005264", "04252614"], "04252614")).toBe("04252614");
  });

  it("finds nothing rather than guess", () => {
    expect(find(["4006381333931"], "4006381333932")).toBeNull();
    expect(find([null, ""], "00000000")).toBeNull();
    expect(find(["042100005264"], "rice")).toBeNull();
    // Two things answer to another reading of it.
    expect(find(["042100005264", "0042100005264"], "425261")).toBeNull();
  });
});

describe("sameCode", () => {
  it("compares product codes as people type them", () => {
    expect(sameCode("4011", "04011")).toBe(true);
    expect(sameCode("RICE-5", " rice-5 ")).toBe(true);
    expect(sameCode("RICE-5", "rice")).toBe(false);
    expect(sameCode("0", "00")).toBe(true);
    expect(sameCode(null, "")).toBe(false);
    expect(sameCode("", "")).toBe(false);
  });
});

describe("isBarcode", () => {
  it("tells a code from a search, and a whole code from part of one", () => {
    expect(isBarcode("012345678905")).toBe(true);
    expect(isBarcode("425261")).toBe(true);
    expect(isBarcode("1234")).toBe(false);
    expect(isBarcode("7up")).toBe(false);
    expect(isWholeBarcode("4006381333931")).toBe(true);
    expect(isWholeBarcode("4006381333932")).toBe(false);
    // A phone number is not one, whatever its digits.
    expect(isWholeBarcode("7135550142")).toBe(false);
  });
});
