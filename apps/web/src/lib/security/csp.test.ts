import { describe, expect, it } from "vitest";
import { buildCsp, createNonce, sentryIngestOrigin, type CspInput } from "./csp";
import { summarizeCspReport } from "./csp-report";
import { parseLegalBody } from "../../content/legal";

const base: CspInput = {
  nonce: "bm9uY2Vub25jZW5vbmNl",
  audience: "customer",
  pathname: "/",
  development: false,
  https: true,
  supabaseUrl: "https://abc.supabase.co",
  sentryDsn: null,
  turnstile: false,
  googleSignIn: false,
  maps: false,
  staffOrigins: [],
};

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1) ?? null;

describe("buildCsp (ADR-077)", () => {
  it("allows scripts only with this request's nonce, never inline or eval in production", () => {
    const csp = buildCsp(base);
    expect(directive(csp, "script-src")).toBe("'self' 'nonce-bm9uY2Vub25jZW5vbmNl' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(directive(csp, "object-src")).toBe("'none'");
    expect(directive(csp, "base-uri")).toBe("'none'");
    expect(directive(csp, "frame-ancestors")).toBe("'none'");
    expect(directive(csp, "frame-src")).toBe("'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp.endsWith("report-uri /api/csp-report")).toBe(true);
  });

  it("lets the dev server use eval and its websocket, and leaves http alone", () => {
    const csp = buildCsp({ ...base, development: true, https: false });
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp, "connect-src")).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("frames Google's map on the main site only", () => {
    expect(directive(buildCsp({ ...base, maps: true }), "frame-src")).toBe("https://www.google.com");
    expect(directive(buildCsp({ ...base, maps: true }), "script-src")).not.toContain("google");
  });

  it("reaches Supabase for photos and the realtime socket", () => {
    const csp = buildCsp(base);
    expect(directive(csp, "img-src")).toBe("'self' data: blob: https://abc.supabase.co");
    expect(directive(csp, "connect-src")).toBe("'self' https://abc.supabase.co wss://abc.supabase.co");
  });

  it("allows Stripe on the Pay page only", () => {
    expect(buildCsp(base)).not.toContain("stripe");
    const pay = buildCsp({ ...base, pathname: "/orders/MK-261221-5001/pay" });
    expect(directive(pay, "frame-src")).toBe("https://js.stripe.com https://hooks.stripe.com");
    expect(directive(pay, "connect-src")).toContain("https://api.stripe.com");
    expect(directive(pay, "script-src")).toContain("https://js.stripe.com");
    expect(buildCsp({ ...base, pathname: "/orders/MK-261221-5001/pay/extra" })).not.toContain("stripe");
    // Staff hosts never load Stripe, even on a path of that shape.
    expect(buildCsp({ ...base, audience: "staff", pathname: "/orders/x/pay" })).not.toContain("stripe");
  });

  it("compiles WebAssembly on a room check only, on staff hosts only (ADR-128)", () => {
    const staff = { ...base, audience: "staff" as const };
    expect(
      directive(buildCsp({ ...staff, pathname: "/assets/checks/0b6c1f8e-1d2a-4b8e-9a51-6f0c2d7e4a11" }), "script-src"),
    ).toBe("'self' 'nonce-bm9uY2Vub25jZW5vbmNl' 'strict-dynamic' 'wasm-unsafe-eval'");
    // The stock tablet's room checks and barcodes (ADR-156), on its own page only.
    expect(buildCsp({ ...staff, pathname: "/tablet" })).toContain("wasm-unsafe-eval");
    expect(buildCsp({ ...staff, pathname: "/tablet/pair" })).not.toContain("wasm");
    expect(buildCsp({ ...staff, pathname: "/assets/checks" })).not.toContain("wasm");
    expect(buildCsp({ ...staff, pathname: "/assets/checks/x/y" })).not.toContain("wasm");
    expect(buildCsp({ ...staff, pathname: "/assets" })).not.toContain("wasm");
    expect(buildCsp({ ...base, pathname: "/assets/checks/x" })).not.toContain("wasm");
    expect(directive(buildCsp({ ...staff, pathname: "/assets/checks/x" }), "script-src")?.split(" ")).not.toContain(
      "'unsafe-eval'",
    );
  });

  it("allows Turnstile on customer hosts when it is on, never on staff hosts", () => {
    const on = buildCsp({ ...base, turnstile: true });
    expect(directive(on, "frame-src")).toBe("https://challenges.cloudflare.com");
    expect(buildCsp({ ...base, turnstile: true, audience: "staff" })).not.toContain("cloudflare");
  });

  it("limits where forms post: staff hosts to the staff apps (handoff), customers to themselves", () => {
    const staff = buildCsp({
      ...base,
      audience: "staff",
      staffOrigins: ["https://admin.makolamarketplace.com", "https://pos.makolamarketplace.com"],
    });
    expect(directive(staff, "form-action")).toBe(
      "'self' https://admin.makolamarketplace.com https://pos.makolamarketplace.com",
    );
    expect(directive(buildCsp(base), "form-action")).toBe("'self'");
    expect(directive(buildCsp({ ...base, googleSignIn: true }), "form-action")).toBe(
      "'self' https://abc.supabase.co https://accounts.google.com",
    );
  });

  it("sends browser errors to Sentry's ingest host only", () => {
    expect(sentryIngestOrigin("https://key@o12.ingest.us.sentry.io/345")).toBe("https://o12.ingest.us.sentry.io");
    expect(sentryIngestOrigin("not a url")).toBeNull();
    expect(directive(buildCsp({ ...base, sentryDsn: "https://k@o1.ingest.sentry.io/2" }), "connect-src")).toContain(
      "https://o1.ingest.sentry.io",
    );
  });

  it("makes a fresh 128-bit nonce each time", () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(a);
  });
});

describe("summarizeCspReport", () => {
  it("keeps the directive, the blocked origin and the page path, nothing else", () => {
    expect(
      summarizeCspReport({
        "csp-report": {
          "document-uri": "https://kitchen.makolamarketplace.com/track/abcdefghijklmnopqrstuvwxyz123456?x=secret",
          "effective-directive": "script-src-elem",
          "blocked-uri": "https://evil.example/steal.js?c=cookie",
        },
      }),
    ).toEqual(["directive=script-src-elem blocked=https://evil.example page=/track/[token]"]);
  });

  it("reads the Reporting API format and ignores other report types", () => {
    expect(
      summarizeCspReport([
        { type: "deprecation", body: {} },
        {
          type: "csp-violation",
          body: { effectiveDirective: "img-src", blockedURL: "data", documentURL: "https://makola.test/a" },
        },
      ]),
    ).toEqual(["directive=img-src blocked=data page=/a"]);
    expect(summarizeCspReport("nonsense")).toEqual([]);
  });
});

describe("parseLegalBody", () => {
  it("reads headings, paragraphs and lists from plain text", () => {
    expect(parseLegalBody("## What we collect\n\nYour name\nand email.\n\n- Orders\n- Payments")).toEqual([
      { kind: "heading", text: "What we collect" },
      { kind: "paragraph", text: "Your name and email." },
      { kind: "list", items: ["Orders", "Payments"] },
    ]);
  });
});
