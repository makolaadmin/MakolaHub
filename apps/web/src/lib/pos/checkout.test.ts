import { describe, expect, it } from "vitest";
import {
  cashAmounts,
  findBarcode,
  isBarcode,
  onlyWeighed,
  pressKey,
  quickItems,
  toCents,
  type KeypadKey,
} from "./checkout";
import type { PosItem, PosVariant } from "./types";

const variant = (over: Partial<PosVariant> = {}): PosVariant => ({
  variant_id: "v",
  name: "Regular",
  is_default: true,
  sold_by: "unit",
  unit: "each",
  price_cents: 100,
  compare_at_cents: null,
  offer_label: null,
  offer_unit_discount_cents: null,
  is_available: true,
  barcode: null,
  stock: null,
  ...over,
});
const item = (name: string, variants: PosVariant[], over: Partial<PosItem> = {}): PosItem => ({
  offering_id: name,
  division_location_id: "o",
  division_id: "d",
  division_code: "store",
  product_id: name,
  name,
  image_path: null,
  category_ids: [],
  is_featured: false,
  sort_order: 0,
  variants,
  modifier_groups: [],
  ...over,
});
const type = (keys: string, kind: "cash" | "count" | "weight") =>
  [...keys].reduce((text, key) => pressKey(text, (key === "<" ? "back" : key) as KeypadKey, kind), "");

describe("cash", () => {
  it("offers the notes a customer hands over, always more than the total", () => {
    expect(cashAmounts(6730)).toEqual([7000, 8000, 10000]);
    expect(cashAmounts(420)).toEqual([500, 1000, 2000]);
    expect(cashAmounts(1200)).toEqual([1500, 2000, 5000]);
    expect(cashAmounts(2000)).toEqual([2500, 3000, 4000]);
    expect(cashAmounts(9500)).toEqual([10000, 12000, 14000]);
    expect(cashAmounts(10050)).toEqual([10500, 11000, 12000]);
  });
  it("reads what was typed", () => {
    expect(toCents("70")).toBe(7000);
    expect(toCents("70.")).toBe(7000);
    expect(toCents("$1,067.35")).toBe(106735);
    expect(toCents("0.29")).toBe(29);
    expect(toCents("")).toBeNull();
    expect(toCents("1.234")).toBeNull();
  });
});

describe("the keypad", () => {
  it("types cash with at most two decimals", () => {
    expect(type("67.305", "cash")).toBe("67.30");
    expect(type("..5", "cash")).toBe("0.5");
    expect(type("007", "cash")).toBe("7");
    expect(type("1234567", "cash")).toBe("12345");
    expect(type("12<", "cash")).toBe("1");
  });
  it("types a count without decimals and a weight with them", () => {
    expect(type("1.2", "count")).toBe("12");
    expect(type("123", "count")).toBe("12");
    expect(type("1.35", "weight")).toBe("1.35");
    expect(type("<", "weight")).toBe("");
  });
});

describe("scanning", () => {
  const items = [
    item("Rice", [variant({ variant_id: "5lb", barcode: "012345678905" }), variant({ variant_id: "10lb" })]),
    item("Beans", [variant({ variant_id: "b", barcode: "4006381333931" })]),
  ];
  it("finds the size a code belongs to, with or without leading zeros", () => {
    expect(findBarcode(items, "012345678905")?.variant.variant_id).toBe("5lb");
    expect(findBarcode(items, "0012345678905")?.variant.variant_id).toBe("5lb");
    expect(findBarcode(items, " 4006381333931 ")?.item.name).toBe("Beans");
    expect(findBarcode(items, "4006381333932")).toBeNull();
    expect(findBarcode(items, "00000000")).toBeNull();
  });
  it("tells a barcode from a search", () => {
    expect(isBarcode("012345678905")).toBe(true);
    expect(isBarcode("1234")).toBe(false);
    expect(isBarcode("7up")).toBe(false);
  });
});

describe("quick items", () => {
  it("shows what cannot be scanned and can be sold, Featured first", () => {
    const list = [
      item("Scanned", [variant({ barcode: "12345678" })], { is_featured: true }),
      item("Sold out", [variant({ stock: 0 })], { is_featured: true }),
      item("Yam", [variant()], { sort_order: 1 }),
      item("Goat Meat", [variant()], { sort_order: 9, is_featured: true }),
      item("Plantain", [variant()], { sort_order: 1 }),
    ];
    expect(quickItems(list, 6).map((i) => i.name)).toEqual(["Goat Meat", "Plantain", "Yam"]);
    expect(quickItems(list, 1)).toHaveLength(1);
  });
  it("knows what only needs its weight", () => {
    const meat = variant({ sold_by: "weight", unit: "lb" });
    expect(onlyWeighed(item("Goat Meat", [meat]))).toBe(true);
    expect(onlyWeighed(item("Goat Meat", [meat, variant()]))).toBe(false);
    expect(onlyWeighed(item("Rice", [variant()]))).toBe(false);
  });
});
