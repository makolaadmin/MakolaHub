import { describe, expect, it } from "vitest";
import { actionLabel, areaLabel, auditFilters, auditHref, fieldChanges, fieldLabel, toAuditLog } from "./audit";

describe("audit log (M3.7, ADR-080)", () => {
  it("names actions in plain words, with a readable fallback", () => {
    expect(actionLabel("inventory.received")).toBe("Stock received");
    expect(actionLabel("promotion.banner.move")).toBe("Banner moved");
    expect(actionLabel("promotion.code.off")).toBe("Promo code turned off");
    expect(actionLabel("outlet.something_new")).toBe("Something new");
    expect(areaLabel("inventory.counted")).toBe("Stock");
    expect(actionLabel("staff.mfa_reset")).toBe("Two-step sign-in reset");
    expect(actionLabel("role.archived")).toBe("Role deleted");
    expect(actionLabel("tax.rate_changed")).toBe("Tax rate changed");
    expect(actionLabel("tax.rate_confirmed")).toBe("Tax rate confirmation or note saved");
    expect(areaLabel("tax.rate_changed")).toBe("Sales tax");
    expect(areaLabel("future_area.x")).toBe("Future area");
  });

  it("keeps only known filters", () => {
    expect(
      auditFilters({ area: "inventory", staff: "0190a3c2-1111-7000-8000-000000000001", from: "2026-12-01", to: "x" }),
    ).toEqual({ area: "inventory", staffId: "0190a3c2-1111-7000-8000-000000000001", from: "2026-12-01", to: null });
    expect(auditFilters({ area: "secrets", staff: "nope", from: ["2026-12-01"] })).toEqual({
      area: null,
      staffId: null,
      from: null,
      to: null,
    });
  });

  it("keeps the filters and the page in the address", () => {
    const none = { area: null, staffId: null, from: null, to: null };
    expect(auditHref(none)).toBe("/audit");
    expect(auditHref({ ...none, area: "order", from: "2026-12-01" }, 2)).toBe(
      "/audit?area=order&from=2026-12-01&page=2",
    );
  });

  it("shows what changed, field by field", () => {
    expect(fieldChanges({ price: 500, name: "Jollof" }, { price: 650, name: "Jollof" })).toEqual([
      { field: "price", before: "500", after: "650" },
    ]);
    expect(fieldChanges(null, { status: "active" })).toEqual([{ field: "status", before: null, after: "active" }]);
    expect(fieldChanges(null, null)).toEqual([]);
    expect(fieldChanges({ tags: ["a"] }, { tags: ["a", "b"] })[0]).toEqual({
      field: "tags",
      before: '["a"]',
      after: '["a","b"]',
    });
    expect(fieldLabel("unit_cost_cents")).toBe("Unit cost cents");
  });

  it("reads the database's answer defensively", () => {
    const log = toAuditLog({
      entries: [
        {
          id: "1",
          at: "2026-12-22T10:00:00Z",
          action: "staff.signed_in",
          entity_type: "staff_member",
          actor_kind: "odd",
        },
      ],
      total: 51,
      timezone: "America/New_York",
      people: [{ id: "p", name: "Ama" }],
    });
    expect(log.entries[0]).toMatchObject({ actorKind: "system", who: "System", entityId: null, before: null });
    expect(log).toMatchObject({ total: 51, timeZone: "America/New_York", people: [{ id: "p", name: "Ama" }] });
  });
});

describe("exports in the log (ADR-126)", () => {
  it("names each export and its area", () => {
    expect(actionLabel("export.customers")).toBe("Customers exported");
    expect(areaLabel("export.stock")).toBe("Exports");
  });
  it("shows the filters as plain words", () => {
    expect(fieldChanges(null, { rows: 42, filters: { search: "ama", type: "guest" } })).toEqual([
      { field: "filters", before: null, after: "Search: ama · Type: guest" },
      { field: "rows", before: null, after: "42" },
    ]);
    expect(fieldChanges(null, { rows: 0, filters: {} })[0]!.after).toBe("None");
  });
});
