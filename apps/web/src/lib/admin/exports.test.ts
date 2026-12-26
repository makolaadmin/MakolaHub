import { describe, expect, it } from "vitest";
import { ordersCsv } from "../../components/admin/orders/order-export";
import type { AdminProduct } from "./catalogue";
import { customersCsv } from "./customer-export";
import type { CustomerRow } from "./customers";
import type { OrderRow } from "./orders";
import { productsCsv } from "./product-export";
import { parseCsv, readImport } from "./product-import";
import type { StockItem } from "./stock";
import { stockCsv } from "./stock-export";

const variant = (over: Partial<AdminProduct["variants"][number]> = {}): AdminProduct["variants"][number] => ({
  id: "v1",
  name: "Regular",
  isDefault: true,
  soldBy: "each",
  unit: "each",
  sku: null,
  barcode: null,
  pieces: null,
  priceCents: 599,
  imageUrl: null,
  ...over,
});
const product = (over: Partial<AdminProduct> = {}): AdminProduct => ({
  offeringId: "o1",
  productId: "p1",
  slug: "semolina",
  name: "Semolina flour",
  description: "Fine, for swallow",
  brand: "Mama Gold",
  status: "active",
  availableOnline: true,
  availablePos: true,
  isFeatured: false,
  snapEligible: true,
  inventoryMode: "tracked",
  soldOut: false,
  imageId: null,
  imageUrl: null,
  photos: [],
  categoryIds: ["c1"],
  taxCategoryId: "t1",
  prepMinutes: null,
  variants: [variant()],
  fromPriceCents: 599,
  priceUnit: null,
  updatedAt: "2026-12-24T12:00:00Z",
  ...over,
});
const taxes = [{ id: "t1", code: "grocery", name: "Grocery (exempt)" }];
const rowsOf = (csv: string) => parseCsv(csv.replace(/^\uFEFF/, "")).filter((r) => r.some(Boolean));

describe("productsCsv", () => {
  it("writes a line for each size, with the division's price, starting with the Import template's columns", () => {
    const csv = productsCsv(
      [
        {
          code: "store",
          categories: [{ id: "c1", name: "African pantry" }],
          products: [
            product({
              variants: [
                variant({ name: "1 kg", barcode: "00000000000017", isDefault: true }),
                variant({ id: "v2", name: "2 kg", isDefault: false, priceCents: 1049 }),
              ],
            }),
          ],
        },
      ],
      taxes,
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const rows = rowsOf(csv);
    expect(rows[0]!.slice(0, 9)).toEqual([
      "Name",
      "Brand",
      "Pack",
      "Price",
      "Barcode",
      "SKU",
      "Category",
      "Tax",
      "Description",
    ]);
    expect(rows[1]).toEqual([
      "Semolina flour",
      "Mama Gold",
      "1 kg",
      "5.99",
      "00000000000017",
      "",
      "African pantry",
      "Grocery (exempt)",
      "Fine, for swallow",
      "Store",
      "Active",
      "Each",
      "Yes",
      "Yes",
      "Yes",
    ]);
    expect(rows[2]!.slice(2, 4)).toEqual(["2 kg", "10.49"]);
  });

  it("reads back through Import as the same products", () => {
    const csv = productsCsv(
      [{ code: "store", categories: [{ id: "c1", name: "African pantry" }], products: [product()] }],
      taxes,
    );
    const read = readImport(csv);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.problems).toEqual([]);
    expect(read.products).toHaveLength(1);
    expect(read.products[0]!.packs[0]).toMatchObject({ name: "Regular", price_cents: 599 });
  });

  it("leaves SNAP empty for the Kitchen and keeps a formula from running", () => {
    const rows = rowsOf(
      productsCsv(
        [{ code: "kitchen", categories: [], products: [product({ name: "=1+1", categoryIds: [], brand: null })] }],
        taxes,
      ),
    );
    expect(rows[1]![0]).toBe("'=1+1");
    expect(rows[1]![9]).toBe("Kitchen");
    expect(rows[1]![14]).toBe("");
  });
});

describe("stockCsv", () => {
  const item: StockItem = {
    offeringId: "o1",
    variantId: "v1",
    name: "Goat meat",
    size: null,
    mode: "tracked_allow_negative",
    unit: "lb",
    onHand: 2.5,
    lowStockAt: 5,
    updatedAt: "2026-12-25T03:00:00Z",
    barcode: null,
    sku: "GM-1",
  };
  it("writes the quantity as a number, the status, and the day in the outlet's time zone", () => {
    const rows = rowsOf(stockCsv([{ division: "store", item }], "America/Chicago"));
    expect(rows[1]).toEqual([
      "Goat meat",
      "",
      "Store",
      "2.5",
      "lb",
      "Low",
      "5",
      "Keeps selling",
      "",
      "GM-1",
      "2026-12-24",
    ]);
  });
});

describe("customersCsv", () => {
  const customer: CustomerRow = {
    id: "c1",
    name: "Ama Mensah",
    email: "ama@example.test",
    phone: "+17135550100",
    has_account: false,
    created_via: "pos",
    created_at: "2026-11-01T18:00:00Z",
    blocked: true,
    orders: 3,
    last_order_at: null,
  };
  it("writes the type as the list names it, and a phone number as text", () => {
    const rows = rowsOf(customersCsv([customer], "America/Chicago"));
    expect(rows[0]).toEqual(["Name", "Email", "Phone", "Type", "Orders", "Last order", "Since", "Blocked"]);
    expect(rows[1]).toEqual(["Ama Mensah", "ama@example.test", "'+17135550100", "Till", "3", "", "2026-11-01", "Yes"]);
  });
});

describe("ordersCsv", () => {
  const order = {
    id: "g1",
    label: "K-12",
    division_code: "kitchen",
    division_location_id: "a",
    method: "pickup",
    status: "ready",
    hold_reason: null,
    scheduled_for: null,
    version: 1,
    total_cents: 2350,
    prep_estimate_minutes: null,
    accepted_at: null,
    ready_at: null,
    items: [
      {
        name: "Jollof rice",
        variant_name: null,
        quantity: 2,
        line_subtotal_cents: 0,
        line_total_cents: 0,
        modifiers: [],
      },
    ],
    order_id: "o1",
    order_ref: "MKA-0012",
    display_number: "12",
    channel: "pos",
    placed_at: "2026-12-24T19:05:00Z",
    contact_name: "Kofi",
    customer_note: null,
    other_groups: 0,
    payment_status: "paid",
    unknown_at: "2026-12-24T21:00:00Z",
  } as unknown as OrderRow;
  it("writes the local time, the status the list shows and the total in dollars", () => {
    const rows = rowsOf(ordersCsv([order], "America/Chicago"));
    expect(rows[1]).toEqual([
      "12",
      "MKA-0012",
      "2026-12-24 13:05",
      "Kitchen",
      "POS",
      "Pickup",
      "Not marked collected",
      "Kofi",
      expect.stringContaining("Jollof rice"),
      "23.5",
      "Yes",
    ]);
  });
});
