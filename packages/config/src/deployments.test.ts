import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_IDS } from "./apps";
import { checkSupabaseTarget, DEPLOYMENTS, parseDeployment, parseLiveApps, type Deployment } from "./deployments";
import { EnvError, readServerEnv, type PublicEnv } from "./env";
import { HOLDING_PATH, routeRequest } from "./route-request";

const prod: PublicEnv = { appEnv: "production", rootDomain: "makolamarketplace.com", scheme: "https" };
const PROD_REF = "abcdefghijklmnopqrst";
const STAGING_REF = "tsrqponmlkjihgfedcba";
const known: { staging: Deployment; production: Deployment } = {
  staging: { ...DEPLOYMENTS.staging, supabaseProjectRef: STAGING_REF },
  production: { ...DEPLOYMENTS.production, supabaseProjectRef: PROD_REF },
};

describe("live apps (M1.9 launch gate)", () => {
  it("defaults to landing only in production and to every app elsewhere", () => {
    expect(parseLiveApps(undefined, "production")).toEqual(["landing"]);
    expect(parseLiveApps("", "preview")).toEqual(APP_IDS);
    expect(parseLiveApps(undefined, "development")).toEqual(APP_IDS);
    expect(parseLiveApps("all", "production")).toEqual(APP_IDS);
  });

  it("accepts a list in registry order and rejects unknown apps or a list without landing", () => {
    expect(parseLiveApps("pos, landing,kitchen,admin", "production")).toEqual(["landing", "kitchen", "admin", "pos"]);
    expect(() => parseLiveApps("landing,shop", "production")).toThrow(EnvError);
    expect(() => parseLiveApps("kitchen", "production")).toThrow(/must include landing/);
  });

  it("serves the holding page for every page of an app that is not live", () => {
    const liveApps = ["landing"] as const;
    for (const pathname of ["/", "/sign-in", "/account", "/holding", "/kitchen/orders"]) {
      expect(routeRequest({ host: "admin.makolamarketplace.com", pathname, liveApps }, prod)).toEqual({
        kind: "rewrite",
        app: "admin",
        pathname: HOLDING_PATH,
      });
    }
    // The /admin redirect does not leak a non-live back office either.
    expect(routeRequest({ host: "kitchen.makolamarketplace.com", pathname: "/admin", liveApps }, prod)).toMatchObject({
      pathname: HOLDING_PATH,
    });
  });

  it("keeps the health check and refuses every other API of an app that is not live", () => {
    const liveApps = ["landing"] as const;
    expect(routeRequest({ host: "pos.makolamarketplace.com", pathname: "/api/health", liveApps }, prod)).toEqual({
      kind: "pass",
      app: "pos",
    });
    for (const pathname of ["/api/me", "/api/session/realtime-token", "/api"]) {
      expect(routeRequest({ host: "kitchen.makolamarketplace.com", pathname, liveApps }, prod)).toEqual({
        kind: "not-found",
        reason: "not-live",
      });
    }
  });

  it("routes live apps as before, and the holding tree is unreachable by path", () => {
    const liveApps = ["landing", "kitchen"] as const;
    expect(routeRequest({ host: "kitchen.makolamarketplace.com", pathname: "/menu", liveApps }, prod)).toEqual({
      kind: "rewrite",
      app: "kitchen",
      pathname: "/kitchen/menu",
    });
    expect(routeRequest({ host: "makolamarketplace.com", pathname: "/holding", liveApps }, prod)).toEqual({
      kind: "rewrite",
      app: "landing",
      pathname: "/landing/holding",
    });
  });
});

describe("a shop server (ADR-133)", () => {
  it("serves only the staff apps, and never a customer app", () => {
    expect(parseDeployment(undefined)).toBe("cloud");
    expect(parseDeployment("site")).toBe("site");
    expect(() => parseDeployment("edge")).toThrow(EnvError);
    expect(parseLiveApps(undefined, "production", "site")).toEqual(["admin", "pos"]);
    expect(parseLiveApps("pos", "production", "site")).toEqual(["pos"]);
    expect(() => parseLiveApps("admin,pos,kitchen", "production", "site")).toThrow(/only admin and pos/);
    expect(() => parseLiveApps("all", "production", "site")).toThrow(EnvError);
  });

  it("uses its own database, never a hosted project, on its own domain", () => {
    const site = { deployment: "site" as const, appEnv: "production" as const, rootDomain: "bellfort.makola-ops.com" };
    expect(
      checkSupabaseTarget({ ...site, supabaseUrl: "https://db.bellfort.makola-ops.com", projectRef: undefined }),
    ).toEqual([]);
    expect(
      checkSupabaseTarget({ ...site, supabaseUrl: `https://${PROD_REF}.supabase.co`, projectRef: undefined }, known),
    ).toHaveLength(1);
  });

  it("answers a customer host with the holding page", () => {
    const env: PublicEnv = { appEnv: "development", rootDomain: "bellfort.localtest.me:3100", scheme: "http" };
    const liveApps = parseLiveApps(undefined, "development", "site");
    expect(routeRequest({ host: "bellfort.localtest.me:3100", pathname: "/", liveApps }, env)).toMatchObject({
      kind: "rewrite",
      pathname: HOLDING_PATH,
    });
    expect(routeRequest({ host: "pos.bellfort.localtest.me:3100", pathname: "/", liveApps }, env)).toMatchObject({
      kind: "rewrite",
      app: "pos",
    });
  });
});

describe("Supabase project guard", () => {
  const url = (ref: string) => `https://${ref}.supabase.co`;

  it("requires production to name its project and use it", () => {
    const base = { appEnv: "production" as const, rootDomain: "makolamarketplace.com" };
    expect(checkSupabaseTarget({ ...base, supabaseUrl: url(PROD_REF), projectRef: PROD_REF })).toEqual([]);
    expect(checkSupabaseTarget({ ...base, supabaseUrl: url(PROD_REF), projectRef: undefined })).toEqual([
      "SUPABASE_PROJECT_REF: required in production",
    ]);
    expect(checkSupabaseTarget({ ...base, supabaseUrl: url(STAGING_REF), projectRef: PROD_REF })).toHaveLength(1);
    expect(checkSupabaseTarget({ ...base, supabaseUrl: "http://127.0.0.1:55321", projectRef: PROD_REF })).toHaveLength(
      1,
    );
    expect(checkSupabaseTarget({ ...base, supabaseUrl: url(STAGING_REF), projectRef: STAGING_REF }, known)).toEqual([
      "SUPABASE_PROJECT_REF: is not the production project",
    ]);
  });

  it("refuses a production build on any other root domain", () => {
    expect(
      checkSupabaseTarget({
        appEnv: "production",
        rootDomain: "staging.makolamarketplace.com",
        supabaseUrl: url(PROD_REF),
        projectRef: PROD_REF,
      }),
    ).toEqual(["NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: production must use makolamarketplace.com"]);
  });

  it("keeps every other environment off the production project once it is known", () => {
    const staging = { appEnv: "preview" as const, rootDomain: "staging.makolamarketplace.com" };
    expect(checkSupabaseTarget({ ...staging, supabaseUrl: url(STAGING_REF), projectRef: undefined }, known)).toEqual(
      [],
    );
    expect(checkSupabaseTarget({ ...staging, supabaseUrl: url(PROD_REF), projectRef: undefined }, known)).toEqual([
      "a preview environment must never use the production Supabase project",
      "NEXT_PUBLIC_SUPABASE_URL: staging must use the staging Supabase project",
    ]);
    expect(
      checkSupabaseTarget(
        { appEnv: "development", rootDomain: "localtest.me:3000", supabaseUrl: undefined, projectRef: PROD_REF },
        known,
      ),
    ).toEqual(["a development environment must never use the production Supabase project"]);
    expect(
      checkSupabaseTarget({
        appEnv: "development",
        rootDomain: "localtest.me:3000",
        supabaseUrl: "http://127.0.0.1:55321",
        projectRef: undefined,
      }),
    ).toEqual([]);
  });

  it("is part of the startup check, with the live-app list", () => {
    const env = {
      MAKOLA_APP_ENV: "production",
      NEXT_PUBLIC_MAKOLA_APP_ENV: "production",
      NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "makolamarketplace.com",
      NEXT_PUBLIC_SUPABASE_URL: url(PROD_REF),
    } as NodeJS.ProcessEnv;
    expect(() => readServerEnv(env)).toThrow(/SUPABASE_PROJECT_REF: required in production/);
    expect(readServerEnv({ ...env, SUPABASE_PROJECT_REF: PROD_REF }).liveApps).toEqual(["landing"]);
    expect(() => readServerEnv({ ...env, SUPABASE_PROJECT_REF: PROD_REF, MAKOLA_LIVE_APPS: "pos" })).toThrow(
      /must include landing/,
    );
  });
});

describe("recorded project refs (scripts/set-project-refs.mjs)", () => {
  // The Deploy workflow pushes auth settings to the project named in supabase/config.jsonc,
  // while the app pins itself to DEPLOYMENTS: the two must name the same projects.
  const config = readFileSync(new URL("../../../supabase/config.jsonc", import.meta.url), "utf8");
  const remoteRef = (name: string) =>
    new RegExp(`"${name}": \\{\\s*"project_id": "([a-z]{20})"`).exec(config)?.[1] ?? "(missing)";
  const PLACEHOLDER = { staging: "stagingprojectrefxxx", production: "productionprojectref" } as const;

  it.each(["staging", "production"] as const)("%s is the same in config.jsonc and DEPLOYMENTS", (name) => {
    expect(remoteRef(name)).toBe(DEPLOYMENTS[name].supabaseProjectRef ?? PLACEHOLDER[name]);
  });

  it("staging and production are different projects", () => {
    expect(remoteRef("staging")).not.toBe(remoteRef("production"));
  });
});
