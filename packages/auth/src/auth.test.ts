import { describe, expect, it } from "vitest";
import type { PublicEnv } from "@makola/config";
import {
  audienceForApp,
  checkSameOrigin,
  isSessionCookieName,
  isStaffLoginEmail,
  isStaffOrigin,
  safeNextPath,
  sessionCookieOptions,
  staffLoginDomain,
} from "./index";

const dev: PublicEnv = { appEnv: "development", rootDomain: "localhost:3000", scheme: "http" };
const prod: PublicEnv = { appEnv: "production", rootDomain: "makolamarketplace.com", scheme: "https" };

describe("safeNextPath (SECURITY §7.4)", () => {
  it.each(["/", "/kitchen", "/kitchen/menu?tab=2#top", "/orders/1042-K", "/a%20b"])("keeps %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    ["absolute URL", "https://evil.example/"],
    ["protocol-relative", "//evil.example"],
    ["backslash trick", "/\\evil.example"],
    ["backslash later", "/foo\\..\\..\\evil"],
    ["tab inside", "/\t/evil.example"],
    ["newline", "/\n/evil.example"],
    ["encoded slash", "/%2F%2Fevil.example"],
    ["dot segment before a double slash", "/.//evil.example"],
    ["parent segment before a double slash", "/..//evil.example/x"],
    ["encoded dot segment", "/%2e//evil.example"],
    ["dot segments later in the path", "/a/..//evil.example"],
    ["encoded backslash", "/%5cevil.example"],
    ["javascript scheme", "javascript:alert(1)"],
    ["relative without slash", "kitchen"],
    ["empty", ""],
    ["too long", `/${"a".repeat(600)}`],
    ["not a string", 42],
    ["null", null],
  ])("refuses %s", (_label, value) => {
    expect(safeNextPath(value)).toBeNull();
  });

  it("normalises dot segments without leaving the host", () => {
    expect(safeNextPath("/a/../b")).toBe("/b");
  });
});

describe("session cookies (SECURITY §7.2)", () => {
  it("shares the customer cookie across the parent domain, HttpOnly", () => {
    expect(sessionCookieOptions("customer", prod)).toMatchObject({
      name: "mk-cust",
      domain: "makolamarketplace.com",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
    expect(sessionCookieOptions("customer", dev)).toMatchObject({ domain: "localhost", secure: false });
  });

  it("keeps the staff cookie host-only, HttpOnly", () => {
    const staff = sessionCookieOptions("staff", prod);
    expect(staff).toMatchObject({ name: "mk-staff", httpOnly: true, secure: true, sameSite: "lax" });
    expect(staff).not.toHaveProperty("domain");
  });

  it("maps each app to its audience", () => {
    expect(audienceForApp("kitchen")).toBe("customer");
    expect(audienceForApp("store")).toBe("customer");
    expect(audienceForApp("admin")).toBe("staff");
    expect(audienceForApp("pos")).toBe("staff");
    // The main site holds the shared account pages (ADR-051).
    expect(audienceForApp("landing")).toBe("customer");
  });

  it("recognises cookie chunks of one audience only", () => {
    expect(isSessionCookieName("mk-staff.0", "staff")).toBe(true);
    expect(isSessionCookieName("mk-cust", "staff")).toBe(false);
    expect(isSessionCookieName("mk-staffx", "staff")).toBe(false);
    expect(isSessionCookieName("mk-cust-code-verifier", "customer")).toBe(true);
  });

  it("recognises synthetic staff login addresses", () => {
    expect(staffLoginDomain(prod)).toBe("staff-login.makolamarketplace.com");
    expect(isStaffLoginEmail("X@Staff-Login.makolamarketplace.com", prod)).toBe(true);
    expect(isStaffLoginEmail("ama@example.com", prod)).toBe(false);
    expect(isStaffLoginEmail("a@staff-login.localhost", dev)).toBe(true);
  });
});

describe("origin checks (SECURITY §7.5, §12.4)", () => {
  it("accepts only staff hosts as handoff sources", () => {
    expect(isStaffOrigin("https://admin.makolamarketplace.com", prod)).toBe(true);
    expect(isStaffOrigin("https://pos.makolamarketplace.com", prod)).toBe(true);
    expect(isStaffOrigin("https://kitchen.makolamarketplace.com", prod)).toBe(false);
    expect(isStaffOrigin("https://makolamarketplace.com", prod)).toBe(false);
    expect(isStaffOrigin("https://admin.makolamarketplace.com.evil.example", prod)).toBe(false);
    expect(isStaffOrigin("http://admin.makolamarketplace.com", prod)).toBe(false);
    expect(isStaffOrigin(null, prod)).toBe(false);
    expect(isStaffOrigin("http://pos.localhost:3000", dev)).toBe(true);
  });

  it("compares Origin, then Referer, with the expected origin", () => {
    const expected = "https://admin.makolamarketplace.com";
    expect(checkSameOrigin(new Headers({ origin: expected }), expected)).toEqual({ ok: true });
    expect(checkSameOrigin(new Headers({ referer: `${expected}/kitchen` }), expected)).toEqual({ ok: true });
    expect(checkSameOrigin(new Headers({ origin: "https://evil.example" }), expected).ok).toBe(false);
    expect(checkSameOrigin(new Headers(), expected).ok).toBe(false);
  });
});
