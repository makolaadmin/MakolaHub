import { NextResponse, type NextRequest } from "next/server";
import {
  getApp,
  getAppOrigin,
  HOLDING_PATH,
  readLiveApps,
  readPublicEnv,
  routeRequest,
  type AppId,
} from "@makola/config";
import { audienceForApp } from "@makola/auth";
import { createCookieClient } from "@makola/auth/supabase";
import { buildCsp, createNonce } from "@/lib/security/csp";

/**
 * Hostname routing (ARCHITECTURE §4.3) and session refresh (SECURITY §7.2). The
 * routing decision itself is the pure, unit-tested `routeRequest` in @makola/config.
 */
export async function proxy(request: NextRequest) {
  const trustForwarded = process.env.MAKOLA_TRUST_FORWARDED_HOST === "true";
  const host = (trustForwarded && request.headers.get("x-forwarded-host")) || request.headers.get("host");

  const env = readPublicEnv();
  const decision = routeRequest(
    {
      host,
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      previewApp: request.cookies.get("mk_preview_app")?.value ?? null,
      // Until an app launches, production serves its holding page (M1.9).
      liveApps: readLiveApps(),
    },
    env,
  );

  switch (decision.kind) {
    case "not-found":
      return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    case "redirect":
    case "dev-host-redirect":
      return NextResponse.redirect(decision.location, decision.status);
    case "pass":
    case "rewrite": {
      const holding = decision.kind === "rewrite" && decision.pathname === HOLDING_PATH;
      // A holding page never reads or refreshes a session.
      const refreshed = holding ? [] : await refreshSession(request, decision.app);
      // Overwrite any client-supplied value: only the proxy decides the app.
      const headers = new Headers(request.headers);
      headers.set("x-makola-app", decision.app);
      headers.set("x-makola-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      // A fresh nonce per request (ADR-077). Next.js reads it from this request header
      // and puts it on its own scripts; the browser gets the same policy.
      const csp = contentSecurityPolicy(decision.app, request.nextUrl.pathname, env.scheme === "https");
      headers.set("content-security-policy", csp);
      let response: NextResponse;
      if (decision.kind === "pass") {
        response = NextResponse.next({ request: { headers } });
      } else {
        const url = request.nextUrl.clone();
        url.pathname = decision.pathname;
        response = NextResponse.rewrite(url, { request: { headers } });
      }
      for (const cookie of refreshed) response.cookies.set(cookie.name, cookie.value, cookie.options);
      response.headers.set("content-security-policy", csp);
      // Staff applications and holding pages stay out of search engines (SECURITY §7.6).
      // So does all of staging: it is served on real domains, with test data.
      if (holding || getApp(decision.app).audience === "staff" || env.appEnv === "preview") {
        response.headers.set("x-robots-tag", "noindex");
      }
      return response;
    }
  }
}

function contentSecurityPolicy(app: AppId, pathname: string, https: boolean): string {
  const audience = getApp(app).audience;
  return buildCsp({
    nonce: createNonce(),
    audience,
    pathname,
    development: process.env.NODE_ENV === "development",
    https,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? null,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN || null,
    turnstile: Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY),
    googleSignIn: process.env.MAKOLA_GOOGLE_SIGN_IN === "true",
    // Every customer site has the marketplace's header and footer, with the address (ADR-106).
    maps: audience === "customer",
    staffOrigins: audience === "staff" ? [getAppOrigin("admin"), getAppOrigin("pos")] : [],
  });
}

/** Customer routes that need a fresh session; public menu pages stay cacheable (SECURITY §7.2). */
const CUSTOMER_SESSION_ROUTES = /^\/(account|checkout|orders|auth)(\/|$)/;

interface CookieWrite {
  name: string;
  value: string;
  options: Record<string, unknown>;
}

/**
 * Refreshes an expired access token on authenticated route trees: every staff
 * route, and the customer account, checkout and order routes. New cookies are
 * written to the forwarded request (so this request's server code sees them)
 * and to the response. Public pages never touch auth cookies.
 */
async function refreshSession(request: NextRequest, app: AppId): Promise<CookieWrite[]> {
  const audience = audienceForApp(app);
  if (!audience) return [];
  if (audience === "customer" && !CUSTOMER_SESSION_ROUTES.test(request.nextUrl.pathname)) return [];
  const cookieName = audience === "staff" ? "mk-staff" : "mk-cust";
  if (!request.cookies.getAll().some((c) => c.name.startsWith(cookieName))) return [];

  const writes: CookieWrite[] = [];
  const client = createCookieClient(audience, {
    getAll: () => request.cookies.getAll(),
    set: (name, value, options) => {
      request.cookies.set(name, value);
      writes.push({ name, value, options });
    },
  });
  try {
    await client.auth.getClaims();
  } catch {
    // Auth unreachable: the page's own session check decides.
  }
  return writes;
}

export const config = {
  // Static media, Next.js internals and the favicon skip the proxy. Everything else,
  // including /api, is routed by host.
  matcher: ["/((?!_next/static|_next/image|media/|favicon\\.ico$).*)"],
};
