import { describe, expect, it } from "vitest";
import { APP_IDS, RESERVED_PATH_SEGMENTS } from "./apps";
import { EnvError, parsePublicEnv, readServerEnv, type PublicEnv } from "./env";
import { normaliseHost, resolveApp } from "./resolve-app";
import { devHostRedirect, routeRequest } from "./route-request";
import { getAppUrl, trustedOrigins } from "./urls";

const dev: PublicEnv = { appEnv: "development", rootDomain: "localhost:3000", scheme: "http" };
const prod: PublicEnv = { appEnv: "production", rootDomain: "makolamarketplace.com", scheme: "https" };
const preview: PublicEnv = { appEnv: "preview", rootDomain: "staging.makolamarketplace.com", scheme: "https" };

describe("app registry", () => {
  it("never uses a reserved path segment as an app id", () => {
    for (const id of APP_IDS) expect(RESERVED_PATH_SEGMENTS).not.toContain(id);
  });
});

describe("resolveApp", () => {
  it.each([
    ["localhost:3000", "landing"],
    ["kitchen.localhost:3000", "kitchen"],
    ["store.localhost:3000", "store"],
    ["admin.localhost:3000", "admin"],
    ["pos.localhost:3000", "pos"],
  ])("maps %s to %s in development", (host, app) => {
    expect(resolveApp(host, dev)?.app).toBe(app);
  });

  it("maps production hosts", () => {
    expect(resolveApp("makolamarketplace.com", prod)?.app).toBe("landing");
    expect(resolveApp("admin.makolamarketplace.com", prod)?.app).toBe("admin");
  });

  it("normalises case and a trailing dot", () => {
    expect(resolveApp("KITCHEN.LocalHost:3000", dev)?.app).toBe("kitchen");
    expect(resolveApp("kitchen.makolamarketplace.com.", prod)?.app).toBe("kitchen");
    expect(normaliseHost("kitchen.localhost.:3000")).toBe("kitchen.localhost:3000");
  });

  it.each([
    "",
    "localhost",
    "localhost:3001",
    "evil.example",
    "kitchen.localhost:3000.evil.example",
    "evilkitchen.localhost:3000",
    "kitchen.kitchen.localhost:3000",
    "localhost:3000/path",
    "local host:3000",
    "kitchen.localhost:3000@evil.example",
    "www.makolamarketplace.com",
  ])("rejects %j", (host) => {
    const env = host.includes("makolamarketplace") ? prod : dev;
    expect(resolveApp(host, env)).toBeNull();
  });

  it("rejects a missing host", () => {
    expect(resolveApp(null, dev)).toBeNull();
    expect(resolveApp(undefined, dev)).toBeNull();
  });

  it("accepts the preview cookie only in the preview environment on vercel.app", () => {
    expect(resolveApp("makola-platform-git-x.vercel.app", preview, "admin")?.app).toBe("admin");
    expect(resolveApp("makola-platform-git-x.vercel.app", preview, "nonsense")?.app).toBe("landing");
    expect(resolveApp("makola-platform-git-x.vercel.app", prod, "admin")).toBeNull();
    expect(resolveApp("makola-platform-git-x.vercel.app", dev, "admin")).toBeNull();
    expect(resolveApp("evil.example", preview, "admin")).toBeNull();
  });
});

describe("routeRequest", () => {
  it("rewrites the root of each host to its app tree", () => {
    expect(routeRequest({ host: "localhost:3000", pathname: "/" }, dev)).toEqual({
      kind: "rewrite",
      app: "landing",
      pathname: "/landing",
    });
    expect(routeRequest({ host: "kitchen.localhost:3000", pathname: "/menu/jollof" }, dev)).toEqual({
      kind: "rewrite",
      app: "kitchen",
      pathname: "/kitchen/menu/jollof",
    });
  });

  it("keeps another app's prefix inside the current app's tree, so it 404s", () => {
    expect(routeRequest({ host: "localhost:3000", pathname: "/kitchen" }, dev)).toEqual({
      kind: "rewrite",
      app: "landing",
      pathname: "/landing/kitchen",
    });
    expect(routeRequest({ host: "pos.localhost:3000", pathname: "/landing" }, dev)).toEqual({
      kind: "rewrite",
      app: "pos",
      pathname: "/pos/landing",
    });
  });

  it("serves the Kitchen back office at admin./kitchen", () => {
    expect(routeRequest({ host: "admin.localhost:3000", pathname: "/kitchen/orders" }, dev)).toEqual({
      kind: "rewrite",
      app: "admin",
      pathname: "/admin/kitchen/orders",
    });
  });

  it("redirects /admin on customer hosts to the back office (308)", () => {
    expect(routeRequest({ host: "kitchen.localhost:3000", pathname: "/admin/orders", search: "?s=new" }, dev)).toEqual({
      kind: "redirect",
      app: "kitchen",
      status: 308,
      location: "http://admin.localhost:3000/kitchen/orders?s=new",
    });
    expect(routeRequest({ host: "store.makolamarketplace.com", pathname: "/admin" }, prod)).toMatchObject({
      location: "https://admin.makolamarketplace.com/store",
    });
    expect(routeRequest({ host: "kitchen.localhost:3000", pathname: "/administrator" }, dev)).toMatchObject({
      kind: "rewrite",
    });
    // A backslash in the link never fails the request: it goes to the division's home.
    expect(routeRequest({ host: "kitchen.localhost:3000", pathname: "/admin", search: "?x=\\" }, dev)).toMatchObject({
      kind: "redirect",
      location: "http://admin.localhost:3000/kitchen",
    });
  });

  it("passes platform API routes through on known hosts", () => {
    expect(routeRequest({ host: "pos.localhost:3000", pathname: "/api/health" }, dev)).toEqual({
      kind: "pass",
      app: "pos",
    });
  });

  it("returns not-found for unknown hosts, even for API routes", () => {
    expect(routeRequest({ host: "evil.example", pathname: "/" }, dev).kind).toBe("not-found");
    expect(routeRequest({ host: "evil.example", pathname: "/api/health" }, dev).kind).toBe("not-found");
  });
});

describe("getAppUrl", () => {
  it("builds absolute URLs from the registry", () => {
    expect(getAppUrl("kitchen", "/", dev)).toBe("http://kitchen.localhost:3000/");
    expect(getAppUrl("landing", "/#visit", dev)).toBe("http://localhost:3000/#visit");
    expect(getAppUrl("admin", "/kitchen", prod)).toBe("https://admin.makolamarketplace.com/kitchen");
  });

  it.each(["kitchen", "//evil.example", "https://evil.example", "/\\evil"])("rejects the path %j", (path) => {
    expect(() => getAppUrl("kitchen", path, dev)).toThrow();
  });

  it("lists the five trusted origins", () => {
    expect(trustedOrigins(prod)).toEqual([
      "https://makolamarketplace.com",
      "https://kitchen.makolamarketplace.com",
      "https://store.makolamarketplace.com",
      "https://admin.makolamarketplace.com",
      "https://pos.makolamarketplace.com",
    ]);
  });
});

describe("environment validation", () => {
  it("defaults the scheme from the environment", () => {
    expect(
      parsePublicEnv({ NEXT_PUBLIC_MAKOLA_APP_ENV: "development", NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "localhost:3000" })
        .scheme,
    ).toBe("http");
    expect(
      parsePublicEnv({
        NEXT_PUBLIC_MAKOLA_APP_ENV: "preview",
        NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "staging.makolamarketplace.com",
      }).scheme,
    ).toBe("https");
  });

  it("lists every problem at once", () => {
    try {
      parsePublicEnv({ NEXT_PUBLIC_MAKOLA_APP_ENV: "staging", NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "https://bad/" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect((error as EnvError).problems).toHaveLength(2);
    }
  });

  it("refuses a production build on a local domain or over http", () => {
    expect(() =>
      parsePublicEnv({ NEXT_PUBLIC_MAKOLA_APP_ENV: "production", NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "localhost:3000" }),
    ).toThrow(EnvError);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_MAKOLA_APP_ENV: "production",
        NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "makolamarketplace.com",
        NEXT_PUBLIC_MAKOLA_URL_SCHEME: "http",
      }),
    ).toThrow(EnvError);
  });

  it("requires matching server and public environments and rejects secret-looking public names", () => {
    const base = { NEXT_PUBLIC_MAKOLA_APP_ENV: "development", NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "localhost:3000" };
    expect(readServerEnv({ ...base, MAKOLA_APP_ENV: "development" } as NodeJS.ProcessEnv).trustForwardedHost).toBe(
      false,
    );
    expect(() => readServerEnv({ ...base, MAKOLA_APP_ENV: "production" } as NodeJS.ProcessEnv)).toThrow(/same value/);
    expect(() =>
      readServerEnv({
        ...base,
        MAKOLA_APP_ENV: "development",
        NEXT_PUBLIC_SUPABASE_SECRET_KEY: "x", // check-secrets: allow (fixture for the guard)
      } as NodeJS.ProcessEnv),
    ).toThrow(/NEXT_PUBLIC_ prefix/);
  });

  it("refuses a Finance code window that is not a whole number of minutes (MAK-047)", () => {
    const base = {
      NEXT_PUBLIC_MAKOLA_APP_ENV: "development",
      NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "localhost:3000",
      MAKOLA_APP_ENV: "development",
    };
    for (const ok of [undefined, "", "0", "15", " 15 "]) {
      expect(() => readServerEnv({ ...base, MAKOLA_FINANCE_CODE_MINUTES: ok } as NodeJS.ProcessEnv)).not.toThrow();
    }
    for (const bad of ["15m", "abc", "-5", "2.5"]) {
      expect(() => readServerEnv({ ...base, MAKOLA_FINANCE_CODE_MINUTES: bad } as NodeJS.ProcessEnv)).toThrow(
        /MAKOLA_FINANCE_CODE_MINUTES/,
      );
    }
  });
});

describe("devHostRedirect", () => {
  const devTest: PublicEnv = { appEnv: "development", rootDomain: "localtest.me:3000", scheme: "http" };

  it("sends localhost and <app>.localhost to the configured development root", () => {
    expect(routeRequest({ host: "localhost:3000", pathname: "/", search: "" }, devTest)).toEqual({
      kind: "dev-host-redirect",
      location: "http://localtest.me:3000/",
      status: 307,
    });
    expect(
      routeRequest({ host: "kitchen.localhost:3000", pathname: "/menu/jollof-rice", search: "?a=1" }, devTest),
    ).toEqual({
      kind: "dev-host-redirect",
      location: "http://kitchen.localtest.me:3000/menu/jollof-rice?a=1",
      status: 307,
    });
  });

  it("never redirects outside development, or when the root is localhost itself", () => {
    expect(devHostRedirect({ host: "localhost:3000", pathname: "/" }, { ...devTest, appEnv: "production" })).toBeNull();
    expect(devHostRedirect({ host: "localhost:3000", pathname: "/" }, dev)).toBeNull();
    expect(devHostRedirect({ host: "localtest.me:3000", pathname: "/" }, devTest)).toBeNull();
    expect(devHostRedirect({ host: "evil.com", pathname: "/" }, devTest)).toBeNull();
  });
});
