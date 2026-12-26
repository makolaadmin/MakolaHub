import { afterEach, describe, expect, it, vi } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubText, scrubUrl, sentryOptions } from "./sentry-options";

describe("Sentry scrubbing", () => {
  it("removes query strings, fragments and opaque path tokens from URLs", () => {
    expect(scrubUrl("https://kitchen.makolamarketplace.com/auth/confirm?token_hash=abc&type=recovery")).toBe(
      "https://kitchen.makolamarketplace.com/auth/confirm?[Filtered]",
    );
    expect(scrubUrl("https://kitchen.makolamarketplace.com/orders/track/4f9c0a7d2b8e1f3a6c5d4e7f8a9b0c1d")).toBe(
      "https://kitchen.makolamarketplace.com/orders/track/[Filtered]",
    );
    expect(scrubUrl("/sign-in#secret")).toBe("/sign-in?[Filtered]");
    expect(scrubUrl("/kitchen/orders")).toBe("/kitchen/orders");
  });

  it("drops request material and the user, and masks email addresses", () => {
    const event = scrubEvent({
      message: "No account for ama@example.com",
      request: {
        url: "https://store.makolamarketplace.com/account?email=ama@example.com",
        query_string: "email=ama@example.com",
        cookies: { "mk-cust": "session" },
        headers: { cookie: "mk-cust=session", authorization: "Bearer x" },
        data: { password: "hunter22" },
      },
      user: { email: "ama@example.com", ip_address: "203.0.113.9" },
      exception: { values: [{ value: "Failed for ama@example.com" }] },
      breadcrumbs: [{ message: "fetch", data: { url: "/auth/handoff?secret=00ff", body: "secret=00ff" } }],
    });
    expect(event).toEqual({
      message: "No account for [email]",
      request: { url: "https://store.makolamarketplace.com/account?[Filtered]" },
      exception: { values: [{ value: "Failed for [email]" }] },
      breadcrumbs: [{ message: "fetch", data: { url: "/auth/handoff?[Filtered]" } }],
    });
    expect(JSON.stringify(event)).not.toMatch(/ama@|hunter22|session|00ff|203\.0\.113/);
  });

  it("sends no contexts, extra or tags (the SDK puts the request path, which can hold a tracking token, there)", () => {
    const event = scrubEvent({
      contexts: { nextjs: { request_path: "/track/" + "a".repeat(64) } },
      extra: { note: "x" },
      tags: { t: "1" },
    } as Parameters<typeof scrubEvent>[0]);
    expect(event).not.toHaveProperty("contexts");
    expect(event).not.toHaveProperty("extra");
    expect(event).not.toHaveProperty("tags");
  });

  it("scrubs navigation breadcrumbs", () => {
    expect(scrubBreadcrumb({ data: { from: "/auth/confirm?token_hash=1", to: "/account" } })).toEqual({
      data: { from: "/auth/confirm?[Filtered]", to: "/account" },
    });
  });
});

describe("scrubText (MAK-046)", () => {
  it("masks phone numbers however they are written", () => {
    expect(scrubText("Key (phone)=(+17135550142) already exists")).toBe("Key (phone)=([phone]) already exists");
    expect(scrubText("call (713) 555-0142 or 713.555.0142")).toBe("call [phone] or [phone]");
    expect(scrubText("+44 20 7946 0958")).toBe("[phone]");
  });
  it("keeps dates, times, amounts, order numbers and short numbers", () => {
    const kept = "order MK-261226-5025 at 2026-12-26 17:05:00 for 1406 cents, line 12, part 5025-K";
    expect(scrubText(kept)).toBe(kept);
  });
  it("masks email addresses as before", () => {
    expect(scrubText("for ama@example.com")).toBe("for [email]");
  });
});

describe("Sentry options", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("stays off without a DSN and in development", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    vi.stubEnv("NEXT_PUBLIC_MAKOLA_APP_ENV", "production");
    expect(sentryOptions().enabled).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    vi.stubEnv("NEXT_PUBLIC_MAKOLA_APP_ENV", "development");
    expect(sentryOptions().enabled).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_MAKOLA_APP_ENV", "preview");
    expect(sentryOptions()).toMatchObject({ enabled: true, environment: "preview", sendDefaultPii: false });
  });
});
