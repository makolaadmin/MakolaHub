import { describe, expect, it } from "vitest";
import { financeCodeMinutes, financeIsLocked, lastCodeAt, MAX_FINANCE_CODE_MINUTES } from "./finance-lock";

describe("Finance's own code (ADR-121)", () => {
  it("is off when unset, empty or 0, and a malformed value is refused, not read as off (MAK-047)", () => {
    expect(financeCodeMinutes(undefined)).toBe(0);
    expect(financeCodeMinutes("")).toBe(0);
    expect(financeCodeMinutes("0")).toBe(0);
    expect(() => financeCodeMinutes("15m")).toThrow(/whole number/);
    expect(() => financeCodeMinutes("-5")).toThrow(/whole number/);
    expect(() => financeCodeMinutes("2.5")).toThrow(/whole number/);
    expect(financeCodeMinutes(" 15 ")).toBe(15);
    expect(financeCodeMinutes("100000")).toBe(MAX_FINANCE_CODE_MINUTES);
  });

  it("reads the newest authenticator code from the token, not the password", () => {
    expect(lastCodeAt(null)).toBeNull();
    expect(lastCodeAt({ amr: "totp" })).toBeNull();
    expect(lastCodeAt({ amr: [{ method: "password", timestamp: 1_700_000_000 }] })).toBeNull();
    expect(
      lastCodeAt({
        amr: [
          { method: "totp", timestamp: 1_700_000_100 },
          { method: "password", timestamp: 1_700_000_900 },
          { method: "totp", timestamp: 1_700_000_500 },
          { method: "totp", timestamp: "not a time" },
        ],
      }),
    ).toBe(1_700_000_500);
  });

  it("opens for the minutes after a code, and stays open when off", () => {
    const at = 1_700_000_000;
    expect(financeIsLocked(0, null, at)).toBe(false);
    expect(financeIsLocked(15, null, at)).toBe(true);
    expect(financeIsLocked(15, at, at + 15 * 60)).toBe(false);
    expect(financeIsLocked(15, at, at + 15 * 60 + 1)).toBe(true);
  });
});
