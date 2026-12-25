import { describe, expect, it } from "vitest";
import { newProductPath, productPath, productsPath } from "./product-paths";

describe("product addresses (ADR-093)", () => {
  it("keeps the Kitchen / Store choice, and leaves out All", () => {
    expect(productsPath("all")).toBe("/products");
    expect(productsPath("store")).toBe("/products?show=store");
    expect(productPath("abc", "all")).toBe("/products/abc");
    expect(productPath("abc", "kitchen")).toBe("/products/abc?show=kitchen");
  });

  it("names what was saved, and whose new product it is", () => {
    expect(productsPath("all", { created: "abc" })).toBe("/products?created=abc");
    expect(productsPath("store", { saved: "abc" })).toBe("/products?show=store&saved=abc");
    expect(productsPath("all", { created: "abc", photo: "failed" })).toBe("/products?created=abc&photo=failed");
    expect(productsPath("kitchen", { q: undefined })).toBe("/products?show=kitchen");
    expect(newProductPath("store", "all")).toBe("/products/new?for=store");
    expect(newProductPath("store", "store")).toBe("/products/new?show=store&for=store");
  });
});
