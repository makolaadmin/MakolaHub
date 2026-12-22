import { APP_IDS, APPS, getAppOrigin, type PublicEnv } from "@makola/config";

/**
 * Origin checks for mutating route handlers (SECURITY §7.5). Server Actions
 * already compare Origin with Host; route handlers call these.
 */

/** The request's origin from `Origin`, falling back to `Referer`. */
export function requestOrigin(headers: Headers): string | null {
  const origin = headers.get("origin");
  if (origin && origin !== "null") return origin;
  const referer = headers.get("referer");
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

export type OriginCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Same-origin check against the origin the server resolved for this request. */
export function checkSameOrigin(headers: Headers, expectedOrigin: string): OriginCheck {
  const origin = requestOrigin(headers);
  if (!origin) return { ok: false, reason: "missing Origin" };
  return origin === expectedOrigin ? { ok: true } : { ok: false, reason: `cross-origin request from ${origin}` };
}

/**
 * True when `origin` is one of the staff applications in the registry. The
 * handoff target accepts secrets only from these, never from customer hosts or
 * foreign sites (login CSRF, SECURITY §12.4).
 */
export function isStaffOrigin(origin: string | null, env: PublicEnv): boolean {
  if (!origin) return false;
  return APP_IDS.some((app) => APPS[app].audience === "staff" && getAppOrigin(app, env) === origin);
}
