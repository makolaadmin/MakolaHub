import { describe, expect, it } from "vitest";
import { adminHome, allowedDivisions, currentDivision, switchTarget, visibleSections } from "./admin-nav";

const labels = (allowed: string[], division: "kitchen" | "store" | null) =>
  visibleSections(allowed, division).map((s) => [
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
    expect(currentDivision("/location", "store", ["kitchen", "store"])).toBe("store");
    expect(currentDivision("/location", "bogus", ["kitchen", "store"])).toBe("kitchen");
    // A division in the path the caller does not manage is ignored.
    expect(currentDivision("/store", null, ["kitchen"])).toBe("kitchen");
    expect(currentDivision("/", null, [])).toBeNull();
  });

  it("shows division modules for the current division only, and Soon where it has no page", () => {
    const kitchen = labels(["admin.kitchen"], "kitchen");
    expect(kitchen[0]).toEqual(["-", ["Dashboard", "Orders"]]);
    expect(kitchen[1]).toEqual(["Catalogue", ["Products", "Categories", "Options & extras"]]);
    const store = labels(["admin.kitchen", "admin.store"], "store");
    expect(store[1]).toEqual(["Catalogue", ["Products (soon)", "Categories (soon)", "Options & extras (soon)"]]);
    const finance = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Finance")?.[1];
    expect(finance(kitchen)).toContain("Reports");
    expect(finance(store)).toContain("Reports (soon)");
    // M3.5: Promotions and Rewards open for the Kitchen; the Store has none yet.
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    expect(flat(kitchen)).toEqual(expect.arrayContaining(["Promotions", "Rewards"]));
    expect(flat(store)).toEqual(expect.arrayContaining(["Promotions (soon)", "Rewards (soon)"]));
    // M3.7: simple stock for the Kitchen; suppliers, purchase orders and transfers come later.
    const inventory = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Inventory")?.[1];
    expect(inventory(kitchen)).toEqual([
      "Stock levels",
      "Suppliers (soon)",
      "Purchase orders (soon)",
      "Receiving",
      "Transfers (soon)",
      "Adjustments",
      "Stock counts",
    ]);
    expect(inventory(store)).toContain("Stock levels (soon)");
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
    const flat = labels(["admin.kitchen"], "kitchen").flatMap(([, m]) => m);
    expect(flat).not.toContain("Kitchen displays");
    expect(flat).not.toContain("Printers and devices");
    expect(labels(["admin.location"], null).flatMap(([, m]) => m)).toContain("Kitchen displays");
    // No division at all: no division modules.
    expect(labels(["admin.location"], null).flatMap(([, m]) => m)).not.toContain("Products (soon)");
  });

  it("switches to the same module in the other division when it exists, else the division home", () => {
    expect(switchTarget("/kitchen/products/123", "store")).toBe("/store");
    expect(switchTarget("/store", "kitchen")).toBe("/kitchen");
    expect(switchTarget("/location", "store")).toBe("/store");
    // A page every division shares stays open.
    expect(switchTarget("/staff/abc", "store")).toBe("/staff/abc");
    expect(switchTarget("/customers/abc", "kitchen")).toBe("/customers/abc");
  });

  it("the brand mark opens the first working module", () => {
    expect(adminHome(["admin.kitchen"], "kitchen")).toBe("/kitchen/orders");
    expect(adminHome(["admin.location"], null)).toBe("/kitchen/displays");
    expect(adminHome([], null)).toBe("/workspaces");
  });
});
