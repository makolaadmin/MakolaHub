import { describe, expect, it } from "vitest";
import { safeDecode } from "./safe-decode";

describe("safeDecode", () => {
  it("decodes what decodeURIComponent decodes", () => {
    expect(safeDecode("MK-1042")).toBe("MK-1042");
    expect(safeDecode("rice%20dishes")).toBe("rice dishes");
  });

  it.each(["%E0", "%", "%zz", "a%E0%A4%A"])("gives an empty string for the malformed %s", (value) => {
    expect(safeDecode(value)).toBe("");
  });
});
