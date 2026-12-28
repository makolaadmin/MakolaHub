import { describe, expect, it } from "vitest";
import { exactMatch, partContact, partEmail, partPhone, searchFor, typedAs } from "./customer-lookup";
import type { PosCustomer } from "./types";

const efua: PosCustomer = {
  id: "c-efua",
  name: "Efua Mensah",
  phone: "+17135550142",
  email: "efua@example.com",
  blocked: false,
};

describe("what the cashier typed", () => {
  it("is a name, a phone number or an email", () => {
    expect(typedAs("Efua")).toBe("name");
    expect(typedAs("(713) 555-01")).toBe("phone");
    expect(typedAs("+233 20 123")).toBe("phone");
    expect(typedAs("efua@")).toBe("email");
    expect(typedAs("Table 4")).toBe("name");
    expect(typedAs("")).toBe("name");
  });

  it("is searched from three letters or the last four digits", () => {
    expect(searchFor(" Ef ")).toBe("");
    expect(searchFor(" Efu ")).toBe("Efu");
    expect(searchFor("014")).toBe("");
    expect(searchFor("0142")).toBe("0142");
    expect(searchFor("(713) 555-0142")).toBe("7135550142");
    expect(searchFor("e@x")).toBe("e@x");
  });
});

describe("a whole number or email", () => {
  it("finds the one customer it belongs to", () => {
    expect(exactMatch("713 555 0142", [efua])).toBe(efua);
    expect(exactMatch("Efua@Example.com", [efua])).toBe(efua);
  });

  it("finds nobody while it is unfinished, shared, blocked or only a name", () => {
    expect(exactMatch("555 0142", [efua])).toBeNull();
    expect(exactMatch("efua@example", [efua])).toBeNull();
    expect(exactMatch("Efua Mensah", [efua])).toBeNull();
    expect(exactMatch("7135550142", [efua, { ...efua, id: "c-2" }])).toBeNull();
    expect(exactMatch("7135550142", [{ ...efua, blocked: true }])).toBeNull();
  });
});

describe("what the list shows of a customer", () => {
  it("hides the middle of a number and most of an email", () => {
    expect(partPhone("+17135550142")).toBe("(713) •••-0142");
    expect(partPhone("+233201234567")).toBe("••• 4567");
    expect(partEmail("efua@example.com")).toBe("ef•••@example.com");
    expect(partEmail("ab@example.com")).toBe("a•••@example.com");
    expect(partEmail("a@example.com")).toBe("a•••@example.com");
  });

  it("is the number, or the email when that was found or is all there is", () => {
    expect(partContact(efua)).toBe("(713) •••-0142");
    expect(partContact({ ...efua, found_by: "email" })).toBe("ef•••@example.com");
    expect(partContact({ ...efua, phone: null })).toBe("ef•••@example.com");
    expect(partContact({ ...efua, phone: null, email: null })).toBe("");
  });
});
