import { describe, expect, it } from "vitest";
import {
  adminHome,
  allowedDivisions,
  currentDivision,
  switchTarget,
  visibleSections,
  type DivisionPermissions,
} from "./admin-nav";

// A manager's permissions: every page of the division, and what is still to come.
const MANAGER = [
  "catalogue.view",
  "customers.view",
  "inventory.view",
  "orders.view",
  "promotions.view",
  "reports.view",
  "settings.view",
  "staff.view",
];
const BOTH = { kitchen: MANAGER, store: MANAGER };

const labels = (allowed: string[], division: "kitchen" | "store" | null, permissions: DivisionPermissions = BOTH) =>
  visibleSections(allowed, division, permissions).map((s) => [
    s.group?.label ?? "-",
    s.modules.map((m) => `${m.label}${m.href ? "" : " (soon)"}`),
  ]);

describe("Admin sidebar, grouped by job with a division switch (ADR-060)", () => {
  it("lists the divisions the caller manages, in switch order", () => {
    expect(allowedDivisions(["admin.store", "admin.kitchen"])).toEqual(["kitchen", "store"]);
    expect(allowedDivisions(["admin.location"])).toEqual([]);
  });

  it("takes the division from the path, then the remembered choice, then the first", () => {
    expect(currentDivision("/store", "kitchen", ["kitchen", "store"])).toBe("store");
    expect(currentDivision("/devices", "store", ["kitchen", "store"])).toBe("store");
    expect(currentDivision("/devices", "bogus", ["kitchen", "store"])).toBe("kitchen");
    // A division in the path the caller does not manage is ignored.
    expect(currentDivision("/store", null, ["kitchen"])).toBe("kitchen");
    expect(currentDivision("/", null, [])).toBeNull();
  });

  it("shows division modules for the current division only, and Soon where it has no page", () => {
    const kitchen = labels(["admin.kitchen"], "kitchen");
    expect(kitchen[0]).toEqual(["-", ["Dashboard", "Orders"]]);
    expect(kitchen[1]).toEqual(["Catalogue", ["Products", "Categories", "Options & extras"]]);
    const store = labels(["admin.kitchen", "admin.store"], "store");
    // Options & extras are for dishes only, so the Store does not list them (M5.1).
    expect(store[1]).toEqual(["Catalogue", ["Products", "Categories"]]);
    const finance = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Finance")?.[1];
    expect(finance(kitchen)).toContain("Reports");
    expect(finance(store)).toContain("Reports");
    // Promotions for both; Rewards are the Kitchen's until the owner decides on groceries.
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    expect(flat(kitchen)).toEqual(expect.arrayContaining(["Promotions", "Rewards"]));
    expect(flat(store)).toEqual(
      expect.arrayContaining(["Orders", "Business", "Ordering", "Promotions", "Rewards (soon)"]),
    );
    // M3.7, M5.1: simple stock for both; suppliers, purchase orders and transfers come later.
    const inventory = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Inventory")?.[1];
    expect(inventory(kitchen)).toEqual([
      "Stock levels",
      "Stock history",
      "Suppliers (soon)",
      "Purchase orders (soon)",
      "Transfers (soon)",
    ]);
    expect(inventory(store)).toEqual(inventory(kitchen));
  });

  it("shows the audit log to the admin only (M3.7)", () => {
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    expect(flat(labels(["admin.kitchen", "admin.platform"], "kitchen"))).toContain("Audit log");
    expect(flat(labels(["admin.kitchen"], "kitchen"))).not.toContain("Audit log");
    expect(flat(labels(["admin.kitchen"], "kitchen"))).not.toContain("Audit log (soon)");
  });

  it("shows Staff and Customers, one page each for both divisions, under either division", () => {
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    for (const shared of ["Staff", "Customers"]) {
      expect(flat(labels(["admin.kitchen"], "kitchen"))).toContain(shared);
      expect(flat(labels(["admin.kitchen", "admin.store"], "store"))).toContain(shared);
      expect(flat(labels(["admin.location"], null))).not.toContain(shared);
    }
  });

  it("hides modules the caller may not open, and devices without admin.location", () => {
    const devices = { kitchen: ["devices.manage"], store: ["devices.manage"] };
    expect(labels(["admin.kitchen"], "kitchen", devices).flatMap(([, m]) => m)).not.toContain("Devices");
    // One link, not a group, whichever division is chosen (ADR-091).
    for (const division of ["kitchen", "store", null] as const) {
      expect(labels(["admin.location"], division, devices)).toContainEqual(["-", ["Devices"]]);
    }
    // A Kitchen manager manages the Kitchen's displays; a Store manager has no devices.
    const manager = ["devices.view", "displays.manage"];
    const location = ["admin.location"];
    expect(labels(location, "kitchen", { kitchen: manager }).flatMap(([, m]) => m)).toContain("Devices");
    expect(labels(location, "store", { store: manager }).flatMap(([, m]) => m)).not.toContain("Devices");
    // No division at all: no division modules.
    expect(labels(["admin.location"], null).flatMap(([, m]) => m)).not.toContain("Products (soon)");
  });

  it("shows staff only the pages their permissions open (ADR-082)", () => {
    // A cashier given "Receive stock": the till's own permissions, and the stock pages.
    const cashier = { kitchen: ["admin.access", "customers.view", "inventory.receive", "inventory.view"] };
    expect(labels(["admin.kitchen"], "kitchen", cashier)).toEqual([
      ["-", ["Dashboard"]],
      ["Marketing", ["Customers"]],
      ["Inventory", ["Stock levels", "Stock history"]],
    ]);
    expect(adminHome(["admin.kitchen"], "kitchen", cashier)).toBe("/customers");
    // The same permissions in the Kitchen open nothing in the Store.
    expect(labels(["admin.kitchen", "admin.store"], "store", cashier)).toEqual([["-", ["Dashboard"]]]);
  });

  it("opens Roles and permissions for the admin only", () => {
    const flat = (allowed: string[]) => labels(allowed, "kitchen").flatMap(([, m]) => m);
    expect(flat(["admin.kitchen", "admin.platform"])).toContain("Roles and permissions");
    expect(flat(["admin.kitchen"])).not.toContain("Roles and permissions");
  });

  it("switches to the same module in the other division when it exists, else the division home", () => {
    expect(switchTarget("/kitchen/products/123", "store")).toBe("/store/products");
    expect(switchTarget("/store/stock/history", "kitchen")).toBe("/kitchen/stock/history");
    expect(switchTarget("/kitchen/options", "store")).toBe("/store");
    expect(switchTarget("/store", "kitchen")).toBe("/kitchen");
    expect(switchTarget("/devices", "store")).toBe("/store");
    // A page every division shares stays open.
    expect(switchTarget("/staff/abc", "store")).toBe("/staff/abc");
    expect(switchTarget("/customers/abc", "kitchen")).toBe("/customers/abc");
  });

  it("the brand mark opens the first working module", () => {
    expect(adminHome(["admin.kitchen"], "kitchen", BOTH)).toBe("/kitchen/orders");
    expect(adminHome(["admin.location"], null, { kitchen: ["displays.manage"] })).toBe("/devices");
    expect(adminHome([], null, {})).toBe("/workspaces");
  });
});
