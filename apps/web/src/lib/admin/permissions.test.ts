import { describe, expect, it } from "vitest";
import {
  differsByPlace,
  peopleCount,
  permissionGroups,
  sourceText,
  toggled,
  withNeeded,
  type AccessItem,
  type AccessSource,
  type PermissionInfo,
} from "./permissions";

const p = (key: string, needs: string[] = [], apps: string[] = []): PermissionInfo => ({
  key,
  module: key.split(".")[0]!,
  label: key,
  requires_mfa: false,
  cross_division: false,
  needs,
  apps,
  admin_only: false,
  is_live: true,
});
const ALL = [
  p("admin.access"),
  p("pos.access"),
  p("orders.view", [], ["admin.access", "pos.access"]),
  p("orders.cancel", ["orders.view"], ["admin.access", "pos.access"]),
  p("pos.order.create", [], ["pos.access"]),
  p("inventory.view", [], ["admin.access"]),
  p("inventory.receive", ["inventory.view"], ["admin.access"]),
];
const sorted = (set: Set<string>) => [...set].sort();

describe("permissions (ADR-082)", () => {
  it("ticking one brings the page and the app it needs, as the database does", () => {
    expect(sorted(toggled(ALL, new Set(), "inventory.receive", true))).toEqual([
      "admin.access",
      "inventory.receive",
      "inventory.view",
    ]);
    expect(sorted(withNeeded(ALL, ["orders.view", "pos.order.create"]))).toEqual([
      "orders.view",
      "pos.access",
      "pos.order.create",
    ]);
    expect(sorted(withNeeded(ALL, ["orders.view"]))).toEqual(["admin.access", "orders.view"]);
  });

  it("unticking one drops what cannot work without it, and nothing else", () => {
    const till = withNeeded(ALL, ["pos.order.create", "orders.cancel", "inventory.receive"]);
    expect(sorted(toggled(ALL, till, "inventory.view", false))).not.toContain("inventory.receive");
    // Orders are still used at the till when Admin goes.
    expect(sorted(toggled(ALL, till, "admin.access", false))).toEqual([
      "orders.cancel",
      "orders.view",
      "pos.access",
      "pos.order.create",
    ]);
  });

  it("groups by area, the basics first, and never loses one", () => {
    const groups = permissionGroups([...ALL, p("future.thing")]);
    expect(groups.map((g) => g.label)).toEqual(["Till", "Orders and payments", "Stock", "Administration", "Other"]);
    expect(groups[0]!.items.map((i) => i.key)).toEqual(["pos.access", "pos.order.create"]);
    expect(groups.flatMap((g) => g.items)).toHaveLength(ALL.length + 1);
  });

  it("says where a permission comes from, with the place only when it differs", () => {
    const source = (over: Partial<AccessSource>): AccessSource => ({
      kind: "role",
      name: "Cashier",
      division: "Kitchen",
      location: null,
      expires_at: null,
      ...over,
    });
    const item = (sources: AccessSource[]): AccessItem => ({
      key: "orders.view",
      module: "orders",
      label: "See orders",
      requires_mfa: false,
      is_live: true,
      sources,
      missing: [],
    });
    const both = [source({}), source({ kind: "extra", name: null, division: "Store" })];
    expect(differsByPlace([item([source({})])])).toBe(false);
    expect(differsByPlace([item(both)])).toBe(true);
    expect(sourceText(both, false)).toBe("Cashier, Extra permission");
    expect(sourceText(both, true)).toBe("Cashier (Kitchen), Extra permission (Store)");
  });

  it("counts a person once", () => {
    const person = { id: "1", name: "Ama", is_me: false, division: "Kitchen", location: null };
    expect(
      peopleCount({
        id: "r",
        key: "r",
        name: "R",
        description: null,
        is_system: false,
        permissions: [],
        people: [person, { ...person, division: "Store" }],
      }),
    ).toBe(1);
  });
});
