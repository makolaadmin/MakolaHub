import { createServerClient } from "@supabase/ssr";
import { createClient, type JwtPayload, type SupabaseClient } from "@supabase/supabase-js";
import { readPublicEnv } from "@makola/config";
import { readSupabaseServerEnv, type Database } from "@makola/database";
import { isSessionCookieName, sessionCookieOptions, type SessionAudience } from "./cookies";

/**
 * Supabase clients bound to a session cookie (SECURITY §7.2). Customer and staff
 * sites use Supabase only from the server, through these clients and the
 * publishable key, so RLS applies to every query. Cookie writes are forced to the
 * settings of `sessionCookieOptions`: HttpOnly always, the parent domain only for
 * customers. This module has no Next.js request APIs, so proxy.ts can use it.
 */

export type ApiClient = SupabaseClient<Database, "api">;

export interface CookieAdapter {
  getAll(): { name: string; value: string }[];
  /** Server Components cannot set cookies; their adapter ignores writes (the proxy refreshes). */
  set(name: string, value: string, options: Record<string, unknown>): void;
}

export interface SessionClientOptions {
  /**
   * A registered POS terminal's token (ADR-031): sent as `x-makola-device-token`
   * beside the staff session, so the database records the till. The terminal
   * never acts alone; the cashier's own permissions still decide.
   */
  readonly deviceToken?: string | null;
}

/** A Supabase client whose session lives in the audience's cookie. */
export function createCookieClient(
  audience: SessionAudience,
  adapter: CookieAdapter,
  clientOptions: SessionClientOptions = {},
): ApiClient {
  const { url, publishableKey } = readSupabaseServerEnv();
  const options = sessionCookieOptions(audience, readPublicEnv());
  return createServerClient<Database, "api">(url, publishableKey, {
    db: { schema: "api" },
    ...(clientOptions.deviceToken
      ? { global: { headers: { "x-makola-device-token": clientOptions.deviceToken } } }
      : {}),
    cookieOptions: options,
    cookies: {
      getAll: () => adapter.getAll().filter((c) => isSessionCookieName(c.name, audience)),
      setAll: (list) => {
        for (const cookie of list) {
          if (!isSessionCookieName(cookie.name, audience)) continue;
          // Never pass a `name` option: it would rename a chunk (mk-cust.1) to the base name.
          const { name: _ignored, ...rest } = (cookie.options ?? {}) as Record<string, unknown>;
          void _ignored;
          adapter.set(cookie.name, cookie.value, {
            ...rest,
            httpOnly: true,
            secure: options.secure,
            sameSite: "lax",
            path: "/",
            domain: options.domain,
          });
        }
      },
    },
  }) as unknown as ApiClient;
}

/**
 * A client with no cookie storage, for a sign-in whose result must be checked
 * (account type, family registration) before any cookie is written.
 */
export function createEphemeralClient(): ApiClient {
  const { url, publishableKey } = readSupabaseServerEnv();
  return createClient<Database, "api">(url, publishableKey, {
    db: { schema: "api" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as ApiClient;
}

/**
 * A paired device's client (ADR-027): the publishable key and the device token in
 * the x-makola-device-token header, never in a URL. No Supabase session: the
 * database authenticates the token in private.require_device(). Server-side only;
 * KDS browsers never see the token (it lives in an HttpOnly cookie). The stock tablet
 * (ADR-156) sends the session of the person at it beside its token.
 */
export function createDeviceClient(token: string, tabletSession?: string | null): ApiClient {
  const { url, publishableKey } = readSupabaseServerEnv();
  return createClient<Database, "api">(url, publishableKey, {
    db: { schema: "api" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: {
        "x-makola-device-token": token,
        ...(tabletSession ? { "x-makola-tablet-session": tabletSession } : {}),
      },
    },
  }) as unknown as ApiClient;
}

export interface MakolaClaims extends JwtPayload {
  readonly session_id: string;
  readonly app_metadata?: { readonly account_type?: string };
}

/**
 * The verified JWT claims of the client's session, or null. `getClaims` checks
 * the signature (and refreshes an expired session); never trust `getSession` alone.
 */
export async function getVerifiedClaims(client: ApiClient): Promise<MakolaClaims | null> {
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims || typeof data.claims.session_id !== "string") return null;
  return data.claims as MakolaClaims;
}

export function isStaffClaims(claims: MakolaClaims | null): boolean {
  return claims?.app_metadata?.account_type === "staff";
}
