import { describe, expect, it } from "vitest";
import { parseSecretKey, parseSupabasePublicEnv, SupabaseEnvError } from "./env";
import type { Enum, Row } from "./index";

describe("parseSupabasePublicEnv", () => {
  it("accepts a local URL and publishable key and trims a trailing slash", () => {
    expect(
      parseSupabasePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321/",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
      }),
    ).toEqual({ url: "http://127.0.0.1:55321", publishableKey: "sb_publishable_abc" });
  });

  it("refuses a secret key in the public variable", () => {
    expect(() =>
      parseSupabasePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc", // check-secrets: allow
      }),
    ).toThrow(/secret key was given where the publishable key belongs/);
  });

  it("refuses a non-http URL and reports every problem", () => {
    try {
      parseSupabasePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "ftp://example.com" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SupabaseEnvError);
      expect((error as SupabaseEnvError).problems).toHaveLength(2);
    }
  });
});

describe("parseSecretKey", () => {
  it("accepts only sb_secret_ keys", () => {
    expect(parseSecretKey("sb_secret_abc", "KEY")).toBe("sb_secret_abc"); // check-secrets: allow
    expect(() => parseSecretKey("sb_publishable_abc", "KEY")).toThrow(/KEY: must be a secret key/);
    expect(() => parseSecretKey(undefined, "KEY")).toThrow(SupabaseEnvError);
  });
});

describe("generated types", () => {
  it("expose the business structure", () => {
    const method: Enum<"fulfillment_method"> = "counter_handover";
    const division: Pick<Row<"divisions">, "code" | "short_label"> = { code: "kitchen", short_label: "K" };
    expect([method, division.short_label]).toEqual(["counter_handover", "K"]);
  });
});

describe("database error codes", () => {
  it("every MAKOLA_ code raised in a migration is known to @makola/domain", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const { ERROR_CODES } = await import("@makola/domain");
    const dir = path.resolve(import.meta.dirname, "../../../supabase/migrations");
    const raised = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      for (const match of readFileSync(path.join(dir, file), "utf8").matchAll(/'MAKOLA_([A-Z_]+):/g)) {
        raised.add(match[1]!);
      }
    }
    expect(raised.size).toBeGreaterThan(0);
    expect([...raised].filter((code) => !(ERROR_CODES as readonly string[]).includes(code))).toEqual([]);
  });
});
