import { describe, expect, it } from "vitest";
import { isEmail, normalizePhone } from "./contact";

describe("normalizePhone", () => {
  it.each([
    ["(713) 995-4343", "+17139954343"],
    ["713.995.4343", "+17139954343"],
    ["1 713 995 4343", "+17139954343"],
    ["+1 713 995 4343", "+17139954343"],
    ["+233 24 123 4567", "+233241234567"],
  ])("%s → %s", (input, out) => expect(normalizePhone(input)).toBe(out));

  it.each(["", "12345", "011 713 995 4343", "+0 123 4567", "(113) 995-4343", "phone"])("rejects %j", (input) =>
    expect(normalizePhone(input)).toBeNull(),
  );
});

describe("isEmail", () => {
  it("accepts an address and rejects others", () => {
    expect(isEmail("ama@example.com")).toBe(true);
    expect(isEmail("ama@example")).toBe(false);
    expect(isEmail("ama example.com")).toBe(false);
  });
});
