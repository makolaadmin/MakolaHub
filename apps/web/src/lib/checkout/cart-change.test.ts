import { describe, expect, it } from "vitest";
import { checkoutKey, droppedNames, listNames } from "./cart-change";

const a = { key: "aaaa-1.bbbb-1", quantity: 2 };
const b = { key: "cccc-2.dddd-2.eeee-9", quantity: 1 };

describe("checkoutKey", () => {
  it("joins each line's key and quantity in order", () => {
    expect(checkoutKey([a, b])).toBe("aaaa-1.bbbb-1x2|cccc-2.dddd-2.eeee-9x1");
    expect(checkoutKey([])).toBe("");
  });
});

describe("droppedNames (MAK-015)", () => {
  const shown = checkoutKey([a, b]);
  it("names a line that sold out after the page loaded", () => {
    expect(droppedNames(shown, [a], [{ key: b.key, name: "Jollof", variantName: "Large" }])).toEqual([
      "Jollof · Large",
    ]);
  });
  it("names an item that can no longer be read", () => {
    expect(droppedNames(shown, [a], [{ key: b.key, name: null, variantName: null }])).toEqual(["An item"]);
  });
  it("names the options, so two lines of one dish can be told apart", () => {
    expect(
      droppedNames(shown, [a], [{ key: b.key, name: "Jollof", variantName: null, modifiers: ["Chicken", "Macroni"] }]),
    ).toEqual(["Jollof · Chicken · Macroni"]);
  });
  it("names nothing when every shown line is still ordered, even with a new quantity", () => {
    expect(droppedNames(shown, [{ ...a, quantity: 5 }, b], [])).toEqual([]);
  });
  it("does not name a line the customer took out themselves", () => {
    expect(droppedNames(shown, [a], [])).toEqual([]);
  });
});

describe("listNames", () => {
  it("joins names the way a sentence does", () => {
    expect(listNames([])).toBe("");
    expect(listNames(["Rice"])).toBe("Rice");
    expect(listNames(["Rice", "Fish"])).toBe("Rice and Fish");
    expect(listNames(["Rice", "Fish", "Yam"])).toBe("Rice, Fish and Yam");
  });
});
