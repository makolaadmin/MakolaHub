import { describe, expect, it } from "vitest";
import {
  applyFilters,
  filterCount,
  filtersQuery,
  NO_FILTERS,
  readFilters,
  shelfAddress,
  shelfBrands,
  shelfTopPrice,
  topRows,
  type ShelfItem,
} from "./store-shop";

const item = (name: string, cents: number, extra: Partial<ShelfItem> = {}): ShelfItem => ({
  name,
  brand: null,
  fromPriceCents: cents,
  fromWasCents: null,
  offerLabel: null,
  variants: [{ isAvailable: true }],
  ...extra,
});

const rice = item("Rice", 1899, { brand: "Mama Gold" });
const garri = item("Garri", 699, { brand: "Ola", fromWasCents: 899 });
const chips = item("Chips", 299, { brand: "ola", variants: [{ isAvailable: false }] });
const salt = item("salt", 99);
const shelf = [rice, garri, chips, salt];

describe("store shelves", () => {
  it("lists the four with the most products, and whatever is ticked", () => {
    const rows = [3, 9, 1, 9, 5, 2].map((count, i) => ({ id: i, count }));
    expect(topRows(rows, () => false).map((r) => r.id)).toEqual([1, 3, 4, 0]);
    expect(topRows(rows, (r) => r.id === 2).map((r) => r.id)).toEqual([1, 3, 4, 0, 2]);
  });

  it("keeps the catalogue's order by default", () => {
    expect(applyFilters(shelf, NO_FILTERS)).toEqual(shelf);
  });

  it("sorts by price and by name, ignoring case", () => {
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "price" })).toEqual([salt, chips, garri, rice]);
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "price-desc" })).toEqual([rice, garri, chips, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "name" })).toEqual([chips, garri, rice, salt]);
  });

  it("filters by price range, brand, offer and stock", () => {
    expect(applyFilters(shelf, { ...NO_FILTERS, price: { min: 5, max: 10 } })).toEqual([garri]);
    expect(applyFilters(shelf, { ...NO_FILTERS, price: { min: 10, max: null } })).toEqual([rice]);
    expect(applyFilters(shelf, { ...NO_FILTERS, price: { min: 0, max: 5 } })).toEqual([chips, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, brands: ["OLA"] })).toEqual([garri, chips]);
    expect(applyFilters(shelf, { ...NO_FILTERS, offer: true })).toEqual([garri]);
    expect(applyFilters(shelf, { ...NO_FILTERS, inStock: true })).toEqual([rice, garri, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, brands: ["Ola"], inStock: true })).toEqual([garri]);
  });

  it("includes both ends of the price range, and tops it at the dearest product", () => {
    const five = item("Five", 500);
    const ten = item("Ten", 1000);
    expect(applyFilters([five, ten], { ...NO_FILTERS, price: { min: 5, max: 10 } })).toEqual([five, ten]);
    expect(shelfTopPrice(shelf)).toBe(19);
    expect(shelfTopPrice([ten])).toBe(10);
    expect(shelfTopPrice([])).toBe(0);
  });

  it("lists brands A to Z with counts, one entry whatever the capitals", () => {
    expect(shelfBrands(shelf)).toEqual([
      { name: "Mama Gold", count: 1 },
      { name: "Ola", count: 2 },
    ]);
  });

  it("reads the address and writes it back", () => {
    const params = new URLSearchParams("sort=price&price=5-10&brand=Ola&brand=Ola&offer=1&stock=1&x=1");
    const filters = readFilters(params);
    expect(filters).toEqual({
      sort: "price",
      categories: [],
      price: { min: 5, max: 10 },
      brands: ["Ola"],
      offer: true,
      inStock: true,
    });
    expect(filtersQuery(filters)).toBe("?sort=price&price=5-10&brand=Ola&offer=1&stock=1");
    expect(filterCount(filters)).toBe(4);
    expect(filtersQuery(NO_FILTERS)).toBe("");
  });

  it("gives one category its own page, and keeps several in the query", () => {
    const at = (categories: string[], path: string, words?: string) =>
      shelfAddress({ ...NO_FILTERS, sort: words ? "match" : "price", categories }, path, words);
    expect(at(["snacks"], "/")).toBe("/category/snacks?sort=price");
    expect(at(["snacks", "drinks"], "/category/snacks")).toBe("/?sort=price&category=snacks&category=drinks");
    expect(at([], "/category/snacks")).toBe("/?sort=price");
    expect(at([], "/shop")).toBe("/shop?sort=price");
    expect(at(["snacks"], "/search", "rice")).toBe("/search?q=rice&category=snacks");
    expect(readFilters(new URLSearchParams("category=a&category=a&category=B!&category=c")).categories).toEqual([
      "a",
      "c",
    ]);
  });

  it("keeps a brand's page while it shows only that brand", () => {
    const page = { slug: "mama-gold", name: "Mama Gold" };
    const at = (filters: Partial<typeof NO_FILTERS>) =>
      shelfAddress({ ...NO_FILTERS, ...filters }, "/brand/mama-gold", undefined, page);
    expect(at({ brands: ["Mama Gold"] })).toBe("/brand/mama-gold");
    expect(at({ brands: ["mama gold"], inStock: true })).toBe("/brand/mama-gold?stock=1");
    expect(at({ brands: ["Mama Gold", "Ola"] })).toBe("/?brand=Mama+Gold&brand=Ola");
    expect(at({ brands: ["Mama Gold"], categories: ["rice"] })).toBe("/category/rice?brand=Mama+Gold");
    expect(at({})).toBe("/");
  });

  it("ignores what it does not know, and searches sort by match", () => {
    for (const price of ["abc", "10-5", "5-5", "0-", "-5", "1.555-3", "5", "999999-"]) {
      expect(readFilters(new URLSearchParams({ sort: "cheap", price }))).toEqual(NO_FILTERS);
    }
    const cents = readFilters(new URLSearchParams("price=2.5-6.75"));
    expect(cents.price).toEqual({ min: 2.5, max: 6.75 });
    expect(filtersQuery(cents)).toBe("?price=2.5-6.75");
    const open = readFilters(new URLSearchParams("price=25-"));
    expect(open.price).toEqual({ min: 25, max: null });
    expect(filtersQuery(open)).toBe("?price=25-");
    expect(readFilters(new URLSearchParams("sort=match"))).toEqual(NO_FILTERS);
    const search = readFilters(new URLSearchParams(""), true);
    expect(search.sort).toBe("match");
    expect(filtersQuery(search, true, { q: "rice" })).toBe("?q=rice");
    expect(filtersQuery({ ...search, sort: "name" }, true, { q: "rice" })).toBe("?q=rice&sort=name");
  });
});
