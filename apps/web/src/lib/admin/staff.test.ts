import { describe, expect, it } from "vitest";
import {
  divisionRule,
  roleChoices,
  roleLabel,
  scopeLabel,
  staffFilters,
  usernameProblem,
  withRole,
  type StaffRow,
} from "./staff";

describe("staff", () => {
  it("names a scope", () => {
    expect(scopeLabel({ division: null, location: null })).toBe("Everywhere");
    expect(scopeLabel({ division: "Kitchen", location: null })).toBe("Kitchen · All locations");
    expect(scopeLabel({ division: null, location: "Main Street" })).toBe("All divisions · Main Street");
  });

  it("names a role with where it applies", () => {
    expect(roleLabel({ role: "Cashier", division: "Kitchen", location: null })).toBe("Cashier (Kitchen)");
    expect(roleLabel({ role: "POS supervisor", division: null, location: "Main Street" })).toBe(
      "POS supervisor (Main Street)",
    );
    expect(roleLabel({ role: "Platform admin", division: null, location: null })).toBe("Platform admin");
  });

  it("knows which roles take a division", () => {
    expect(divisionRule("division")).toBe("required");
    expect(divisionRule("platform")).toBe("none");
    expect(divisionRule("any")).toBe("optional");
  });

  it("checks usernames as the database does", () => {
    expect(usernameProblem(" Ama.K ")).toBeNull();
    expect(usernameProblem("ab")).not.toBeNull();
    expect(usernameProblem("ama k")).not.toBeNull();
    expect(usernameProblem(".ama")).not.toBeNull();
    expect(usernameProblem("a".repeat(33))).not.toBeNull();
  });

  it("reads the list filters safely", () => {
    expect(staffFilters({ q: " ama ", status: "suspended", role: "cashier" })).toEqual({
      query: "ama",
      status: "suspended",
      role: "cashier",
    });
    expect(staffFilters({ q: ["x"], status: "boss", role: "Robert'); drop" })).toEqual({
      query: "",
      status: null,
      role: null,
    });
  });

  it("filters by role, and lists the roles to choose from", () => {
    const assign = (role_key: string, role: string) => ({ role_key, role }) as StaffRow["roles"][number];
    const rows = [
      { id: "a", roles: [assign("cashier", "Cashier"), assign("division_staff", "Division staff")] },
      { id: "b", roles: [assign("cashier", "Cashier")] },
      { id: "c", roles: [] },
    ] as unknown as StaffRow[];
    expect(withRole(rows, null)).toHaveLength(3);
    expect(withRole(rows, "cashier").map((r) => r.id)).toEqual(["a", "b"]);
    expect(withRole(rows, "none").map((r) => r.id)).toEqual(["c"]);
    expect(roleChoices(rows, null)).toEqual([
      { key: "cashier", name: "Cashier" },
      { key: "division_staff", name: "Division staff" },
    ]);
    expect(roleChoices(rows, [{ key: "platform_admin", name: "Platform admin" }])).toEqual([
      { key: "platform_admin", name: "Platform admin" },
    ]);
  });
});
