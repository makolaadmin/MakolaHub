import { APPS, type AppId, type PublicEnv } from "@makola/config";

/**
 * Session cookies (SECURITY §7.2). Two kinds of Supabase session never share a
 * cookie: customers use `mk-cust` on the parent domain, so one sign-in covers
 * `kitchen.` and `store.`; staff use a host-only `mk-staff` on each staff host,
 * joined into a session family by the handoff (ADR-047). Both are HttpOnly:
 * no session token is readable by JavaScript on any host.
 */

export type SessionAudience = "customer" | "staff";

export const CUSTOMER_COOKIE = "mk-cust";
export const STAFF_COOKIE = "mk-staff";

export interface SessionCookieOptions {
  readonly name: string;
  readonly domain?: string;
  readonly path: "/";
  readonly sameSite: "lax";
  readonly secure: boolean;
  readonly httpOnly: true;
  readonly maxAge: number;
}

/** The configured root without its port, e.g. `localhost` or `makolamarketplace.com`. */
function rootHost(env: PublicEnv): string {
  return env.rootDomain.replace(/:\d+$/, "");
}

export function sessionCookieOptions(audience: SessionAudience, env: PublicEnv): SessionCookieOptions {
  const common = {
    path: "/",
    sameSite: "lax",
    secure: env.scheme === "https",
    httpOnly: true,
    // The refresh token outlives the access token; staff sessions are capped at
    // 12 hours by the database whatever the cookie says.
    maxAge: audience === "staff" ? 12 * 60 * 60 : 400 * 24 * 60 * 60,
  } as const;
  return audience === "customer"
    ? { name: CUSTOMER_COOKIE, domain: rootHost(env), ...common }
    : { name: STAFF_COOKIE, ...common };
}

/** The session kind an app uses. Every app is a customer or a staff host (ADR-051). */
export function audienceForApp(app: AppId): SessionAudience {
  return APPS[app].audience;
}

/** True for a session cookie or one of its chunks (`mk-staff`, `mk-staff.0`, …). */
export function isSessionCookieName(name: string, audience: SessionAudience): boolean {
  const base = audience === "customer" ? CUSTOMER_COOKIE : STAFF_COOKIE;
  return name === base || name.startsWith(`${base}.`) || name.startsWith(`${base}-`);
}

/**
 * Staff sign in with a username; their auth address is synthetic and never
 * receives email (SECURITY §2.1): `{staff_member_id}@staff-login.<root>`.
 */
export function staffLoginDomain(env: PublicEnv): string {
  return `staff-login.${rootHost(env)}`;
}

export function isStaffLoginEmail(email: string, env: PublicEnv): boolean {
  return email
    .trim()
    .toLowerCase()
    .endsWith(`@${staffLoginDomain(env)}`);
}
