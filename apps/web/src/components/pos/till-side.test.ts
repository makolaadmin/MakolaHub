import { describe, expect, it } from "vitest";
import { openingSide, sideCookie } from "./till-side";

describe("the side a till opens on", () => {
  it("is the one set in Admin until the cashier switches", () => {
    expect(openingSide(undefined, "checkout-a1", "checkout")).toBe("checkout");
    expect(openingSide(sideCookie("order", "checkout-a1"), "checkout-a1", "checkout")).toBe("order");
  });
  it("starts again at the next sign-in, and when Admin changes it", () => {
    expect(openingSide(sideCookie("order", "checkout-a1"), "checkout-b2", "checkout")).toBe("checkout");
    expect(openingSide(sideCookie("checkout", "checkout-a1"), "order-a1", "order")).toBe("order");
  });
  it("ignores anything else in the cookie", () => {
    for (const value of ["checkout", "", "menu.order-a1", "."]) {
      expect(openingSide(value, "order-a1", "order")).toBe("order");
    }
  });
});
