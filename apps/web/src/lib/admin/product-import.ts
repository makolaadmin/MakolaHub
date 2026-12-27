/**
 * The Store's spreadsheet import (M5.7, ADR-098): reading the file. A CSV saved from Excel,
 * Numbers or Google Sheets, one row per pack; rows with the same name are one product's packs.
 * Pure, so it is unit tested. The server reads the file with it and the database checks
 * every product again (api.import_products); nothing here decides a price for the customer.
 */

export const MAX_IMPORT_ROWS = 1000;
/** Products per database call: well inside a request's time limit (100 take about 1.5 s). */
export const IMPORT_BATCH = 100;

export interface ImportPack {
  readonly row: number;
  readonly name: string;
  readonly price_cents: number;
  readonly barcode?: string;
  readonly sku?: string;
  readonly stock?: number;
}

export interface ImportProduct {
  readonly row: number;
  readonly name: string;
  /** The maker's name on the pack (0092, ADR-101). */
  readonly brand?: string;
  readonly description?: string;
  readonly category?: string;
  readonly tax?: string;
  readonly packs: readonly ImportPack[];
}

export interface RowProblem {
  readonly row: number;
  readonly name: string;
  readonly message: string;
}

export type ReadFile =
  | { readonly ok: true; readonly products: readonly ImportProduct[]; readonly problems: readonly RowProblem[] }
  | { readonly ok: false; readonly error: string };

type Column = "name" | "brand" | "pack" | "price" | "barcode" | "sku" | "category" | "tax" | "stock" | "description";

/** Header words as people write them, without case, spaces or punctuation. */
const ALIASES: Record<string, Column> = {
  name: "name",
  product: "name",
  productname: "name",
  item: "name",
  brand: "brand",
  maker: "brand",
  manufacturer: "brand",
  pack: "pack",
  packsize: "pack",
  size: "pack",
  variant: "pack",
  price: "price",
  pricedollars: "price",
  priceusd: "price",
  barcode: "barcode",
  upc: "barcode",
  ean: "barcode",
  gtin: "barcode",
  sku: "sku",
  plu: "sku",
  code: "sku",
  productcode: "sku",
  category: "category",
  aisle: "category",
  tax: "tax",
  taxcategory: "tax",
  stock: "stock",
  stockcount: "stock",
  onhand: "stock",
  quantity: "stock",
  qty: "stock",
  description: "description",
};

/** The template's header and two example rows: one product with two packs. */
export const IMPORT_TEMPLATE = [
  "Name,Brand,Pack,Price,Barcode,SKU,Category,Tax,Stock,Description",
  'Semolina flour,Mama Gold,1 kg,5.99,00000000000017,,African pantry,Grocery (exempt),24,"Fine, for swallow"',
  "Semolina flour,Mama Gold,2 kg,10.49,00000000000024,,African pantry,Grocery (exempt),12,",
].join("\r\n");

/**
 * RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. The delimiter
 * is the one the header line uses most (comma, semicolon or tab). A leading BOM is dropped.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const delimiter = [",", ";", "\t"].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0]!.d;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "3.49", "$3.49", "1,299.00" → cents; null unless a price from 0.01 to 99,999.99. */
export function priceCents(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 ? cents : null;
}

/** Reads the whole file: the products to send, and every row that cannot be sent as it is. */
export function readImport(text: string): ReadFile {
  const rows = parseCsv(text);
  const header = rows[0];
  if (!header) return { ok: false, error: "The file is empty." };
  const columns = header.map((h) => ALIASES[h.toLowerCase().replace(/[^a-z]/g, "")]);
  const at = (column: Column) => columns.indexOf(column);
  if (at("name") < 0 || at("price") < 0) {
    return { ok: false, error: "The file needs a Name column and a Price column. Download the template to start." };
  }
  const body = rows.slice(1).map((cells, index) => ({ cells, row: index + 2 }));
  const filled = body.filter(({ cells }) => cells.some((c) => c.trim() !== ""));
  if (filled.length === 0) return { ok: false, error: "The file has no products under its header." };
  if (filled.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `The file has ${filled.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.` };
  }

  const problems: RowProblem[] = [];
  const groups = new Map<
    string,
    { first: number; name: string; packs: ImportPack[]; cells: Record<string, string>; bad: boolean }
  >();

  for (const { cells, row } of filled) {
    const cell = (column: Column) => (at(column) < 0 ? "" : (cells[at(column)] ?? "").trim());
    const name = cell("name").replace(/\s+/g, " ");
    const problem = (message: string) => problems.push({ row, name: name || `Row ${row}`, message });
    const key = name.toLowerCase();
    let group = groups.get(key);
    if (!group) {
      group = { first: row, name, packs: [], cells: {}, bad: false };
      groups.set(key, group);
    }
    const fail = (message: string) => {
      problem(message);
      group!.bad = true;
    };

    if (!name) {
      fail("Add a name.");
      continue;
    }
    if (name.length > 120) fail("A name is at most 120 characters.");
    const pack = cell("pack").replace(/\s+/g, " ") || "Regular";
    if (pack.length > 80) fail("A pack name is at most 80 characters.");
    if (group.packs.some((p) => p.name.toLowerCase() === pack.toLowerCase())) {
      fail(`Two rows of ${name} are both the "${pack}" pack. Give each pack its own name.`);
    }
    const cents = priceCents(cell("price"));
    if (cents === null) fail("Enter the price like 3.49.");
    const rawBarcode = cell("barcode");
    const barcode = rawBarcode.replace(/[\s-]/g, "");
    if (/e\+?\d/i.test(rawBarcode)) {
      fail(
        `The barcode reads ${rawBarcode}: format the Barcode column as text in the spreadsheet, then save it again.`,
      );
    } else if (barcode && !/^\d{8,14}$/.test(barcode)) fail("A barcode is 8 to 14 digits.");
    const sku = cell("sku");
    if (sku.length > 64) fail("A SKU is at most 64 characters.");
    const rawStock = cell("stock");
    const stock = rawStock === "" ? undefined : Number(rawStock.replace(/,/g, ""));
    if (stock !== undefined && (!Number.isInteger(stock) || stock < 0 || stock > 99_999)) {
      fail("Stock is a whole number from 0 to 99,999, or empty.");
    }
    // A product's brand, category, tax and description come from its first row that has them.
    for (const [column, max] of [
      ["brand", 80],
      ["category", 60],
      ["tax", 80],
      ["description", 500],
    ] as const) {
      const value = cell(column);
      if (!value) continue;
      if (value.length > max) fail(`The ${column} is at most ${max} characters.`);
      const before = group.cells[column];
      if (before === undefined) group.cells[column] = value;
      else if (column !== "description" && before.toLowerCase() !== value.toLowerCase()) {
        const what = column === "tax" ? "tax categories" : column === "brand" ? "brands" : "categories";
        fail(`The rows of ${name} give different ${what}.`);
      }
    }
    if (cents !== null) {
      group.packs.push({
        row,
        name: pack,
        price_cents: cents,
        ...(barcode ? { barcode } : {}),
        ...(sku ? { sku } : {}),
        ...(stock !== undefined && Number.isInteger(stock) ? { stock } : {}),
      });
    }
  }

  // The same barcode twice in the file.
  const seen = new Map<string, string>();
  for (const group of groups.values()) {
    for (const pack of group.packs) {
      if (!pack.barcode) continue;
      const other = seen.get(pack.barcode);
      if (other !== undefined) {
        const message =
          other === group.name ? "Two of its packs have the same barcode." : `${other} has the same barcode.`;
        problems.push({ row: pack.row, name: group.name, message });
        group.bad = true;
      }
      seen.set(pack.barcode, group.name);
    }
    if (group.packs.length > 20) {
      problems.push({ row: group.first, name: group.name, message: "A product has at most 20 packs." });
      group.bad = true;
    }
  }

  const products: ImportProduct[] = [...groups.values()]
    .filter((g) => !g.bad && g.name)
    .map((g) => ({
      row: g.first,
      name: g.name,
      ...(g.cells.brand ? { brand: g.cells.brand } : {}),
      ...(g.cells.description ? { description: g.cells.description } : {}),
      ...(g.cells.category ? { category: g.cells.category } : {}),
      ...(g.cells.tax ? { tax: g.cells.tax } : {}),
      packs: g.packs,
    }));
  return { ok: true, products, problems: problems.sort((a, b) => a.row - b.row) };
}

/** Lists in batches the database takes in one call. */
export function batches<T>(items: readonly T[], size = IMPORT_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
