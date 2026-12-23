import { describe, expect, it } from "vitest";
import { searchItems, type SearchItem } from "./search";

const item = (name: string, description: string | null = null): SearchItem => ({
  id: name,
  division: "kitchen",
  name,
  description,
  imageUrl: null,
  href: "",
  price: "$1.00",
});
const menu = [
  item("Waakye", "Rice and beans"),
  item("Fried Rice"),
  item("Rice Water"),
  item("Licorice"),
  item("Café Latte"),
];
const names = (query: string) => searchItems(menu, query).map((i) => i.name);

describe("landing search", () => {
  it("puts names that start with the words first, then words in the name, then descriptions", () => {
    expect(names("rice")).toEqual(["Rice Water", "Fried Rice", "Licorice", "Waakye"]);
  });
  it("needs every word, in any order", () => {
    expect(names("rice fried")).toEqual(["Fried Rice"]);
    expect(names("rice soup")).toEqual([]);
  });
  it("ignores case, accents and extra spaces, and finds nothing for an empty search", () => {
    expect(names("  CAFE ")).toEqual(["Café Latte"]);
    expect(names("   ")).toEqual([]);
  });
});
