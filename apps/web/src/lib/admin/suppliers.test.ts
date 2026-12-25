import { describe, expect, it } from "vitest";
import { findSuppliers, isOwed, toSupplier, toSupplierList, type SupplierShow } from "./suppliers";

const list = toSupplierList({
  can_edit: true,
  sees_stock: true,
  suppliers: [
    {
      id: "a",
      name: "Accra Foods",
      contact_name: "Ama Mensah",
      phone: "(713) 555-0100",
      is_active: true,
      owing_cents: 12000,
    },
    {
      id: "b",
      name: "Cool Air",
      email: "fix@coolair.test",
      is_active: false,
      without_total: 1,
      last_received_at: null,
    },
  ],
});
const names = (query: string, show: SupplierShow = "all") =>
  findSuppliers(list.suppliers, query, show).map((s) => s.name);

describe("suppliers (ADR-110)", () => {
  it("finds every word in the name, the contact, the phone or the email", () => {
    expect(names("")).toEqual(["Accra Foods", "Cool Air"]);
    expect(names(" foods AMA ")).toEqual(["Accra Foods"]);
    expect(names("555-0100")).toEqual(["Accra Foods"]);
    expect(names("coolair")).toEqual(["Cool Air"]);
    expect(names("accra air")).toEqual([]);
  });

  it("lists those in use, or switched off", () => {
    expect(names("", "on")).toEqual(["Accra Foods"]);
    expect(names("", "off")).toEqual(["Cool Air"]);
    expect(names("accra", "off")).toEqual([]);
  });

  it("lists those to pay: something is owed, or a delivery has no total yet (ADR-112)", () => {
    expect(names("", "pay")).toEqual(["Accra Foods", "Cool Air"]);
    expect(isOwed({ owingCents: 0, withoutTotal: 0 })).toBe(false);
  });

  it("reads a supplier: a free delivery costs $0, and one without a cost costs nothing known", () => {
    const item = { variant_id: "v", division: "store", name: "Yam", unit: "lb", last_received_at: "2026-12-24" };
    const supplier = toSupplier({
      id: "a",
      name: "Accra Foods",
      items: [
        { ...item, last_quantity: 2.5, last_cost_cents: 0 },
        { ...item, last_quantity: "4", last_cost_cents: null },
        { ...item, division: "elsewhere" },
      ],
    });
    expect(supplier.items.map((i) => [i.lastQuantity, i.lastCostCents])).toEqual([
      [2.5, 0],
      [4, null],
    ]);
    expect(supplier).toMatchObject({ canEdit: false, seesStock: false, assets: 0, notes: null, isActive: true });
  });
});
