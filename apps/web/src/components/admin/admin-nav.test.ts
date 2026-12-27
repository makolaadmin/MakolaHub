import { describe, expect, it } from "vitest";
import { adminHome, allowedDivisions, currentDivision, visibleSections, type DivisionPermissions } from "./admin-nav";

// A manager's permissions: every page, and what is still to come.
const MANAGER = [
  "catalogue.edit",
  "catalogue.view",
  "customers.view",
  "inventory.pay",
  "inventory.receive",
  "inventory.view",
  "orders.view",
  "promotions.view",
  "reports.view",
  "settings.view",
  "staff.view",
];
const BOTH = { kitchen: MANAGER, store: MANAGER };

const EITHER = ["admin.kitchen", "admin.store"];
const moduleOf = (
  label: string,
  last: "kitchen" | "store",
  permissions: DivisionPermissions = BOTH,
  allowed = EITHER,
) =>
  visibleSections(allowed, last, permissions)
    .flatMap((s) => s.modules)
    .find((m) => m.label === label);

const labels = (allowed: string[], last: "kitchen" | "store" | null, permissions: DivisionPermissions = BOTH) =>
  visibleSections(allowed, last, permissions).map((s) => [
    s.group?.label ?? "-",
    s.modules.map((m) => `${m.label}${m.href ? "" : " (soon)"}`),
  ]);

describe("Admin sidebar, grouped by job, the same for both divisions (ADR-060, ADR-093)", () => {
  it("lists the divisions the caller manages, the Kitchen first", () => {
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

  it("shows every module of the divisions the caller manages, and Soon where they have no page", () => {
    const kitchen = labels(["admin.kitchen"], "kitchen");
    expect(kitchen[0]).toEqual(["-", ["Dashboard", "Orders"]]);
    expect(kitchen[1]).toEqual(["Catalogue", ["Products", "Categories", "Options & extras"]]);
    const store = labels(["admin.store"], "store", { store: MANAGER });
    // Options & extras are for dishes only, so Store staff do not see them (M5.1).
    expect(store[1]).toEqual(["Catalogue", ["Products", "Categories", "Brands", "Barcodes"]]);
    const finance = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Finance")?.[1];
    expect(finance(kitchen)).toContain("Reports");
    expect(finance(store)).toContain("Reports");
    // Promotions for both; Rewards are one programme for the whole business (ADR-135).
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    expect(flat(kitchen)).toEqual(expect.arrayContaining(["Promotions", "Rewards"]));
    expect(flat(store)).toEqual(
      expect.arrayContaining(["Orders", "Opening hours", "Ordering", "Promotions", "Rewards"]),
    );
    // M3.7, M5.1: simple stock for both, and suppliers (ADR-110), the pay run (ADR-134), purchase
    // orders (ADR-115) and transfers (ADR-119).
    const inventory = (rows: ReturnType<typeof labels>) => rows.find(([g]) => g === "Inventory")?.[1];
    expect(inventory(kitchen)).toEqual(["Stock", "Suppliers", "Pay run", "Purchase orders", "Transfers"]);
    expect(inventory(store)).toEqual(inventory(kitchen));
  });

  it("shows the audit log to the admin only (M3.7)", () => {
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    expect(flat(labels(["admin.kitchen", "admin.platform"], "kitchen"))).toContain("Audit log");
    expect(flat(labels(["admin.kitchen"], "kitchen"))).not.toContain("Audit log");
    expect(flat(labels(["admin.kitchen"], "kitchen"))).not.toContain("Audit log (soon)");
  });

  it("keeps the same sidebar whichever division was last used (ADR-093)", () => {
    expect(labels(EITHER, "store")).toEqual(labels(EITHER, "kitchen"));
    expect(labels(EITHER, "store").flatMap(([, m]) => m)).toEqual(
      expect.arrayContaining(["Options & extras", "Rewards", "Customers", "Staff"]),
    );
  });

  it("opens a page of each division on the one last used, and marks the link on both", () => {
    expect(moduleOf("Opening hours", "store")).toMatchObject({
      href: "/store/hours",
      pages: ["/kitchen/hours", "/store/hours"],
    });
    expect(moduleOf("Opening hours", "kitchen")?.href).toBe("/kitchen/hours");
    // Only the Store's settings are theirs: the link goes there wherever they were last.
    const storeSettings = { kitchen: ["catalogue.view"], store: ["settings.view"] };
    expect(moduleOf("Opening hours", "kitchen", storeSettings)).toMatchObject({
      href: "/store/hours",
      pages: ["/store/hours"],
    });
    expect(moduleOf("Promotions", "kitchen", storeSettings)).toBeUndefined();
    // One list for both, whichever was used last.
    for (const last of ["kitchen", "store"] as const) {
      expect(moduleOf("Promotions", last)).toMatchObject({ href: "/promotions", pages: ["/promotions"] });
      expect(moduleOf("Categories", last)).toMatchObject({ href: "/categories", pages: ["/categories"] });
    }
    // The Kitchen's own pages open from anywhere.
    expect(moduleOf("Options & extras", "store")?.href).toBe("/kitchen/options");
  });

  it("shows Staff and Customers to whoever works in a division", () => {
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    for (const shared of ["Staff", "Customers"]) {
      expect(flat(labels(["admin.kitchen"], "kitchen"))).toContain(shared);
      expect(flat(labels(EITHER, "store"))).toContain(shared);
      expect(flat(labels(["admin.location"], null))).not.toContain(shared);
    }
  });

  it("hides modules the caller may not open, and devices without admin.location", () => {
    const devices = { kitchen: ["devices.manage"], store: ["devices.manage"] };
    expect(labels(["admin.kitchen"], "kitchen", devices).flatMap(([, m]) => m)).not.toContain("Devices");
    // One link, not a group, whichever division was last used (ADR-091).
    for (const division of ["kitchen", "store", null] as const) {
      expect(labels(["admin.location"], division, devices)).toContainEqual(["-", ["Devices"]]);
    }
    // A Kitchen manager manages the Kitchen's displays; a Store manager the Store's (ADR-095).
    const manager = ["devices.view", "displays.manage"];
    const location = ["admin.location"];
    expect(labels(location, "kitchen", { kitchen: manager }).flatMap(([, m]) => m)).toContain("Devices");
    expect(labels(location, "store", { store: manager }).flatMap(([, m]) => m)).toContain("Devices");
    // Who only looks at devices has no link.
    expect(labels(location, "store", { store: ["devices.view"] }).flatMap(([, m]) => m)).not.toContain("Devices");
    // No division at all: no division modules.
    expect(labels(["admin.location"], null).flatMap(([, m]) => m)).not.toContain("Products (soon)");
  });

  it("shows staff only the pages their permissions open (ADR-082)", () => {
    // A cashier given "Receive stock": the till's own permissions, and the stock pages.
    const cashier = { kitchen: ["admin.access", "customers.view", "inventory.receive", "inventory.view"] };
    expect(labels(["admin.kitchen"], "kitchen", cashier)).toEqual([
      ["-", ["Dashboard"]],
      ["Marketing", ["Customers"]],
      ["Inventory", ["Stock", "Suppliers", "Pay run", "Purchase orders", "Transfers"]],
    ]);
    expect(adminHome(["admin.kitchen"], "kitchen", cashier)).toBe("/");
    // Coming from the Store changes nothing (ADR-093).
    expect(labels(EITHER, "store", cashier)).toEqual(labels(["admin.kitchen"], "kitchen", cashier));
    // Permissions in a division whose workspace they do not have count for nothing.
    expect(labels(["admin.store"], "store", cashier)).toEqual([["-", ["Dashboard"]]]);
  });

  it("opens Suppliers for stock and for assets, not for who only looks at assets (ADR-110)", () => {
    const flat = (allowed: string[], permissions: DivisionPermissions) =>
      labels(allowed, null, permissions).flatMap(([, m]) => m);
    // A location manager keeps the assets and has no division of their own.
    expect(flat(["admin.assets"], { kitchen: ["assets.view", "assets.edit"] })).toContain("Suppliers");
    expect(flat(["admin.assets"], { kitchen: ["assets.view"] })).not.toContain("Suppliers");
    expect(flat(["admin.kitchen"], { kitchen: ["catalogue.view"] })).not.toContain("Suppliers");
  });

  it("lists Orders once for both divisions, for whoever sees any orders (ADR-093)", () => {
    const flat = (rows: ReturnType<typeof labels>) => rows.flatMap(([, m]) => m);
    const both = ["admin.kitchen", "admin.store"];
    // Orders of the Store only: the link shows whichever division they were last in.
    const storeOnly = { kitchen: ["catalogue.view"], store: ["orders.view"] };
    expect(flat(labels(both, "kitchen", storeOnly))).toContain("Orders");
    expect(flat(labels(both, "store", storeOnly))).toContain("Orders");
    expect(flat(labels(both, "kitchen", { kitchen: ["catalogue.view"] }))).not.toContain("Orders");
  });

  it("opens Roles and permissions for the admin only", () => {
    const flat = (allowed: string[]) => labels(allowed, "kitchen").flatMap(([, m]) => m);
    expect(flat(["admin.kitchen", "admin.platform"])).toContain("Roles and permissions");
    expect(flat(["admin.kitchen"])).not.toContain("Roles and permissions");
  });

  it("opens the Landing page for the admin only (ADR-149)", () => {
    const flat = (allowed: string[]) => visibleSections(allowed, "kitchen", {}).flatMap((s) => s.modules);
    expect(flat(["admin.kitchen", "admin.platform"]).find((m) => m.label === "Landing page")?.href).toBe(
      "/landing-page",
    );
    expect(flat(["admin.kitchen"]).map((m) => m.label)).not.toContain("Landing page");
  });

  it("opens Settings for the admin only (ADR-107)", () => {
    const flat = (allowed: string[]) => labels(allowed, "kitchen").flatMap(([, m]) => m);
    expect(flat(["admin.kitchen", "admin.platform"])).toContain("Settings");
    expect(flat(["admin.kitchen"]).filter((m) => m?.startsWith("Settings"))).toEqual([]);
  });

  it("the brand mark opens the Dashboard, built since ADR-125", () => {
    expect(adminHome(["admin.kitchen"], "kitchen", BOTH)).toBe("/");
    expect(adminHome(["admin.location"], null, { kitchen: ["displays.manage"] })).toBe("/");
    expect(adminHome([], null, {})).toBe("/workspaces");
  });
});
