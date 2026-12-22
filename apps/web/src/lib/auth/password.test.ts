import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newPasswordProblem, temporaryPassword } from "./password";

describe("staff passwords", () => {
  it("makes temporary passwords in three groups of four, without look-alike characters", () => {
    for (let i = 0; i < 50; i++) {
      const p = temporaryPassword();
      expect(p).toMatch(/^[a-km-np-zA-HJ-NP-Z2-9]{4}-[a-km-np-zA-HJ-NP-Z2-9]{4}-[a-km-np-zA-HJ-NP-Z2-9]{4}$/);
    }
    expect(new Set(Array.from({ length: 50 }, () => temporaryPassword())).size).toBe(50);
  });

  it("skips biased bytes", () => {
    // 255 is above the rejection limit; the generator asks for more bytes.
    let call = 0;
    const p = temporaryPassword((b) => b.fill(call++ === 0 ? 255 : 0));
    expect(p).toBe("aaaa-aaaa-aaaa");
  });

  it("checks a new password", () => {
    expect(newPasswordProblem("short", "short", "ama")).toBe("Use at least 10 characters.");
    expect(newPasswordProblem("x".repeat(73), "x".repeat(73), "ama")).toBe("Use at most 72 characters.");
    expect(newPasswordProblem("my-AMA.k-password", "my-AMA.k-password", "ama.k")).toBe(
      "Do not use your username in the password.",
    );
    expect(newPasswordProblem("aaaaaaaaaaaa", "aaaaaaaaaaaa", "ama")).toBe(
      "Choose a password that is harder to guess.",
    );
    expect(newPasswordProblem("good horse battery", "good horse batter", "ama")).toBe(
      "The two passwords do not match.",
    );
    expect(newPasswordProblem("good horse battery", "good horse battery", "ama.k")).toBeNull();
  });

  it("keeps secure password change off on every Supabase project (R-57)", () => {
    // The first-sign-in change goes through the employee's own session; with this
    // setting on, the auth server would ask for an email code staff cannot receive.
    const config = readFileSync(new URL("../../../../../supabase/config.jsonc", import.meta.url), "utf8");
    const values = [...config.matchAll(/"secure_password_change":\s*(\w+)/g)].map((m) => m[1]);
    expect(values.length).toBeGreaterThanOrEqual(3); // local, staging, production
    expect(new Set(values)).toEqual(new Set(["false"]));
  });
});
