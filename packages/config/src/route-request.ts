import { APPS, type AppId } from "./apps";
import type { PublicEnv } from "./env";
import { resolveApp } from "./resolve-app";
import { getAppUrl } from "./urls";

/**
 * The proxy's routing decision as a pure function, so it can be unit-tested
 * (ARCHITECTURE §4.3, DOMAIN §2).
 */
export type RouteDecision =
  | { readonly kind: "not-found"; readonly reason: "unknown-host" | "not-live" }
  | { readonly kind: "redirect"; readonly app: AppId; readonly location: string; readonly status: 308 }
  | { readonly kind: "dev-host-redirect"; readonly location: string; readonly status: 307 }
  | { readonly kind: "pass"; readonly app: AppId }
  | { readonly kind: "rewrite"; readonly app: AppId; readonly pathname: string };

export interface RouteInput {
  readonly host: string | null;
  readonly pathname: string;
  readonly search?: string;
  readonly previewApp?: string | null;
  /** Apps this deployment serves (`readLiveApps()`). Default: all. */
  readonly liveApps?: readonly AppId[];
}

/** Platform endpoints answered on every known host without rewriting. */
const PASS_THROUGH = /^\/api(\/|$)/;

/**
 * The internal route tree that serves the holding page of an app that is not live
 * yet (M1.9). Every external path is prefixed with an app id, so no URL reaches it.
 */
export const HOLDING_PATH = "/holding";

/**
 * Development only: `localhost` cannot carry the parent-domain customer cookie in
 * Chrome (R-30), so development runs on a root such as `localtest.me:3000`. A
 * request to `localhost` or `<app>.localhost` on the dev server is sent to the
 * same path on the configured root, so the familiar http://localhost:3000 works.
 */
export function devHostRedirect(input: RouteInput, env: PublicEnv): string | null {
  if (env.appEnv !== "development" || !input.host) return null;
  const root = env.rootDomain.replace(/:\d+$/, "");
  if (root === "localhost") return null;
  const match = /^(?:([a-z0-9-]+)\.)?localhost(?::\d+)?$/i.exec(input.host);
  if (!match) return null;
  const sub = match[1] ? `${match[1].toLowerCase()}.` : "";
  return `${env.scheme}://${sub}${env.rootDomain}${input.pathname}${input.search ?? ""}`;
}

export function routeRequest(input: RouteInput, env: PublicEnv): RouteDecision {
  const devLocation = devHostRedirect(input, env);
  if (devLocation) return { kind: "dev-host-redirect", location: devLocation, status: 307 };
  const resolved = resolveApp(input.host, env, input.previewApp);
  if (!resolved) return { kind: "not-found", reason: "unknown-host" };
  const { app } = resolved;
  const { pathname } = input;

  // An app that is not live yet answers every page with the holding page and
  // every API with 404, except the health check that uptime monitoring uses.
  if (input.liveApps && !input.liveApps.includes(app)) {
    if (pathname === "/api/health") return { kind: "pass", app };
    if (PASS_THROUGH.test(pathname)) return { kind: "not-found", reason: "not-live" };
    return { kind: "rewrite", app, pathname: HOLDING_PATH };
  }

  if (PASS_THROUGH.test(pathname)) return { kind: "pass", app };

  // Staff pages never live on customer hosts (ADR-042). Old /admin links redirect
  // to the back office for that division.
  const definition = APPS[app];
  if (definition.audience === "customer" && "division" in definition && /^\/admin(\/|$)/.test(pathname)) {
    const rest = pathname.slice("/admin".length);
    const target = `/${definition.division}${rest}${input.search ?? ""}`;
    return {
      kind: "redirect",
      app,
      status: 308,
      // getAppUrl refuses a backslash (browsers read it as a slash). Such a link goes
      // to the division's home instead of failing the request.
      location: getAppUrl("admin", target.includes("\\") ? `/${definition.division}` : target, env),
    };
  }

  // Every request is rewritten under its own app's route tree. A path such as
  // /kitchen/menu on the landing host therefore becomes /landing/kitchen/menu and
  // 404s, so one host can never serve another app's pages.
  return { kind: "rewrite", app, pathname: pathname === "/" ? `/${app}` : `/${app}${pathname}` };
}
