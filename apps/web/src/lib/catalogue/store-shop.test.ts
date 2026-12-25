import { describe, expect, it } from "vitest";
import {
  applyFilters,
  filterCount,
  filtersQuery,
  NO_FILTERS,
  readFilters,
  shelfBrands,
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
  it("keeps the catalogue's order by default", () => {
    expect(applyFilters(shelf, NO_FILTERS)).toEqual(shelf);
  });

  it("sorts by price and by name, ignoring case", () => {
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "price" })).toEqual([salt, chips, garri, rice]);
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "price-desc" })).toEqual([rice, garri, chips, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, sort: "name" })).toEqual([chips, garri, rice, salt]);
  });

  it("filters by price band, brand, offer and stock", () => {
    expect(applyFilters(shelf, { ...NO_FILTERS, price: "5-10" })).toEqual([garri]);
    expect(applyFilters(shelf, { ...NO_FILTERS, price: "10-25" })).toEqual([rice]);
    expect(applyFilters(shelf, { ...NO_FILTERS, price: "0-5" })).toEqual([chips, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, brands: ["OLA"] })).toEqual([garri, chips]);
    expect(applyFilters(shelf, { ...NO_FILTERS, offer: true })).toEqual([garri]);
    expect(applyFilters(shelf, { ...NO_FILTERS, inStock: true })).toEqual([rice, garri, salt]);
    expect(applyFilters(shelf, { ...NO_FILTERS, brands: ["Ola"], inStock: true })).toEqual([garri]);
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
    expect(filters).toEqual({ sort: "price", price: "5-10", brands: ["Ola"], offer: true, inStock: true });
    expect(filtersQuery(filters)).toBe("?sort=price&price=5-10&brand=Ola&offer=1&stock=1");
    expect(filterCount(filters)).toBe(4);
    expect(filtersQuery(NO_FILTERS)).toBe("");
  });

  it("ignores what it does not know, and searches sort by match", () => {
    expect(readFilters(new URLSearchParams("sort=cheap&price=1-2"))).toEqual(NO_FILTERS);
    expect(readFilters(new URLSearchParams("sort=match"))).toEqual(NO_FILTERS);
    const search = readFilters(new URLSearchParams(""), true);
    expect(search.sort).toBe("match");
    expect(filtersQuery(search, true, { q: "rice" })).toBe("?q=rice");
    expect(filtersQuery({ ...search, sort: "name" }, true, { q: "rice" })).toBe("?q=rice&sort=name");
  });
});
