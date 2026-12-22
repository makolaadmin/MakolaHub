import { describe, expect, it } from "vitest";
import { customerKind, customerName, displayPhone, listHref, listPage, listQuery, listType } from "./customers";

describe("customers", () => {
  it("formats US phones and keeps others in E.164", () => {
    expect(displayPhone("+17135550142")).toBe("(713) 555-0142");
    expect(displayPhone("+233201234567")).toBe("+233201234567");
    expect(displayPhone(null)).toBe("");
  });

  it("names how the customer is known", () => {
    expect(customerKind({ has_account: true, created_via: "guest_checkout" })).toBe("Account");
    expect(customerKind({ has_account: false, created_via: "guest_checkout" })).toBe("Guest");
    expect(customerKind({ has_account: false, created_via: "pos" })).toBe("Till");
    expect(customerKind({ has_account: false, created_via: "integration" })).toBe("Partner");
  });

  it("falls back to the email or phone for a record without a name", () => {
    expect(customerName({ name: " Ama ", email: "a@x.io", phone: null })).toBe("Ama");
    expect(customerName({ name: null, email: "a@x.io", phone: null })).toBe("a@x.io");
    expect(customerName({ name: "", email: null, phone: "+17135550142" })).toBe("(713) 555-0142");
    expect(customerName({ name: null, email: null, phone: null })).toBe("No name");
  });

  it("reads the page and query safely", () => {
    expect(listPage("3")).toBe(3);
    expect(listPage("0")).toBe(1);
    expect(listPage("-2")).toBe(1);
    expect(listPage(["2"])).toBe(1);
    expect(listPage(undefined)).toBe(1);
    expect(listQuery("  ama ")).toBe("ama");
    expect(listQuery("x".repeat(100))).toHaveLength(80);
    expect(listQuery(["a"])).toBe("");
  });

  it("builds list URLs without defaults", () => {
    expect(listHref("", false, 1)).toBe("/customers");
    expect(listHref("ama b", true, 2)).toBe("/customers?q=ama+b&filter=blocked&page=2");
    expect(listHref("ama", false, 1, "till")).toBe("/customers?q=ama&type=till");
  });

  it("reads the Type filter, ignoring anything unknown", () => {
    expect(listType("guest")).toBe("guest");
    expect(listType("staff")).toBeNull();
    expect(listType(undefined)).toBeNull();
  });
});
