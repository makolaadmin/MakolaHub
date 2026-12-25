import { describe, expect, it } from "vitest";
import { IMPORT_TEMPLATE, batches, parseCsv, priceCents, readImport } from "./product-import";

const file = (...lines: string[]) => lines.join("\r\n");

describe("parseCsv", () => {
  it("reads quoted commas, doubled quotes and line breaks, and drops a BOM", () => {
    expect(parseCsv('\uFEFFName,Description\n"Rice, long","He said ""hi""\nthen left"\n')).toEqual([
      ["Name", "Description"],
      ["Rice, long", 'He said "hi"\nthen left'],
    ]);
  });

  it("takes the delimiter the header uses: semicolons and tabs too", () => {
    expect(parseCsv("Name;Price\nGari;3,49")).toEqual([
      ["Name", "Price"],
      ["Gari", "3,49"],
    ]);
    expect(parseCsv("Name\tPrice\r\nGari\t3.49")).toEqual([
      ["Name", "Price"],
      ["Gari", "3.49"],
    ]);
  });
});

describe("priceCents", () => {
  it("reads prices as people type them", () => {
    expect(priceCents("3.49")).toBe(349);
    expect(priceCents("$1,299.5")).toBe(129_950);
    expect(priceCents("7")).toBe(700);
  });

  it("refuses anything that is not a price above zero", () => {
    for (const value of ["", "0", "0.00", "3.499", "-2", "abc", "100000"]) expect(priceCents(value)).toBeNull();
  });
});

describe("readImport", () => {
  it("reads the template: one product with two packs", () => {
    const result = readImport(IMPORT_TEMPLATE);
    expect(result).toMatchObject({ ok: true, problems: [] });
    if (!result.ok) return;
    expect(result.products).toEqual([
      {
        row: 2,
        name: "Semolina flour",
        brand: "Mama Gold",
        description: "Fine, for swallow",
        category: "African pantry",
        tax: "Grocery (exempt)",
        packs: [
          { row: 2, name: "1 kg", price_cents: 599, barcode: "00000000000017", stock: 24 },
          { row: 3, name: "2 kg", price_cents: 1049, barcode: "00000000000024", stock: 12 },
        ],
      },
    ]);
  });

  it("knows headers by other names, and needs only Name and Price", () => {
    const result = readImport(file("Product name,UPC,Price (USD),Qty", "Gari, 0123-4567-8905,3.49,", ""));
    expect(result).toMatchObject({
      ok: true,
      products: [{ name: "Gari", packs: [{ name: "Regular", price_cents: 349, barcode: "012345678905" }] }],
    });
  });

  it("refuses a file without the columns it needs", () => {
    expect(readImport("Title,Cost\nGari,3")).toMatchObject({
      ok: false,
      error: expect.stringContaining("Name column"),
    });
    expect(readImport("")).toMatchObject({ ok: false, error: "The file is empty." });
    expect(readImport("Name,Price\n,\n")).toMatchObject({ ok: false, error: expect.stringContaining("no products") });
  });

  it("lists each row's problem and leaves that product out", () => {
    const result = readImport(
      file(
        "Name,Pack,Price,Barcode,Stock,Category",
        "Gari,500 g,3.49,,10,Pantry",
        "Gari,500 g,3.99,,5,Pantry",
        "Yam flour,,abc,,,",
        "Palm oil,1 L,8.99,6.15E+12,,",
        "Egusi,,4.50,,2.5,",
        "Kola nut,,1.00,,,Snacks",
        "Kola nut,Big,2.00,,,Drinks",
        "Plantain chips,,2.49,12345678,,",
        "Plantain crisps,,2.49,12345678,,",
        "Ogbono,,6.00,,,",
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.problems.map((p) => [p.row, p.message])).toEqual([
      [3, 'Two rows of Gari are both the "500 g" pack. Give each pack its own name.'],
      [4, "Enter the price like 3.49."],
      [5, "The barcode reads 6.15E+12: format the Barcode column as text in the spreadsheet, then save it again."],
      [6, "Stock is a whole number from 0 to 99,999, or empty."],
      [8, "The rows of Kola nut give different categories."],
      [10, "Plantain chips has the same barcode."],
    ]);
    expect(result.products.map((p) => p.name)).toEqual(["Plantain chips", "Ogbono"]);
  });

  it("reads the brand once per product, from Brand or Maker", () => {
    const result = readImport(
      file("Name,Maker,Pack,Price", "Gari,Ola,1 kg,3.49", "Gari,,2 kg,5.99", "Egusi,Ola,,4.00", "Egusi,Iya,Big,6.00"),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.products).toMatchObject([{ name: "Gari", brand: "Ola" }]);
    expect(result.problems.map((p) => [p.row, p.message])).toEqual([[5, "The rows of Egusi give different brands."]]);
  });

  it("caps the rows of one file", () => {
    const rows = Array.from({ length: 1001 }, (_, i) => `Item ${i},1.00`);
    expect(readImport(file("Name,Price", ...rows))).toMatchObject({
      ok: false,
      error: expect.stringContaining("1001"),
    });
  });
});

describe("batches", () => {
  it("splits a list into calls of at most the batch size", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(batches([], 2)).toEqual([]);
  });
});
