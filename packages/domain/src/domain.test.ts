import { describe, expect, it } from "vitest";
import { formatCents, isCents, makolaErrorCode, notOwnerMessage, toCents } from "./index";

describe("money", () => {
  it("accepts whole, non-negative, bounded cents only", () => {
    expect(isCents(150)).toBe(true);
    expect(isCents(0)).toBe(true);
    for (const bad of [-1, 1.5, Number.NaN, Infinity, "150", 10_000_000_000]) expect(isCents(bad)).toBe(false);
    expect(() => toCents(1.5)).toThrow(RangeError);
  });

  it("formats division prices exactly (water is $1.50 at the Kitchen, $1.00 at the Store)", () => {
    expect(formatCents(toCents(150))).toBe("$1.50");
    expect(formatCents(toCents(100))).toBe("$1.00");
    expect(formatCents(toCents(123456))).toBe("$1,234.56");
  });
});

describe("error codes", () => {
  it("reads known codes from database messages and ignores anything else", () => {
    expect(makolaErrorCode("MAKOLA_STALE: group is at version 7")).toBe("STALE");
    expect(makolaErrorCode("MAKOLA_PRICE_CHANGED")).toBe("PRICE_CHANGED");
    expect(makolaErrorCode("MAKOLA_SOMETHING_NEW: x")).toBeNull();
    expect(makolaErrorCode("permission denied for table orders")).toBeNull();
    expect(makolaErrorCode(undefined)).toBeNull();
  });

  it("says where a change is made when the other side owns the row (ADR-133)", () => {
    expect(notOwnerMessage("MAKOLA_NOT_OWNER: products is owned by the cloud; change it in the online Admin")).toMatch(
      /online Admin/,
    );
    expect(notOwnerMessage("MAKOLA_NOT_OWNER: this orders row belongs to 01a2-…; send a request to its owner")).toMatch(
      /at the shop/,
    );
    expect(notOwnerMessage("MAKOLA_STALE: x")).toBeNull();
  });
});
