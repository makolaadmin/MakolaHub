import "server-only";
import { cookies } from "next/headers";
import { readPublicEnv } from "@makola/config";
import { isSessionCookieName, sessionCookieOptions, type SessionAudience } from "./cookies";
import { createCookieClient, type ApiClient, type SessionClientOptions } from "./supabase";

export * from "./supabase";

/** The session client for the current request (Server Components, Server Actions, Route Handlers). */
export async function createSessionClient(
  audience: SessionAudience,
  options: SessionClientOptions = {},
): Promise<ApiClient> {
  const store = await cookies();
  return createCookieClient(
    audience,
    {
      getAll: () => store.getAll(),
      set: (name, value, cookieOptions) => {
        try {
          store.set(name, value, cookieOptions);
        } catch {
          // Rendering a Server Component: cookies are read-only here.
        }
      },
    },
    options,
  );
}

/** Removes every cookie of the audience (sign-out, a stale or foreign session). */
export async function clearSessionCookies(audience: SessionAudience): Promise<void> {
  const store = await cookies();
  // Without `name`: spread into set(), it would replace each chunk's name (mk-cust.0,
  // mk-cust.1) with the base name, and a chunked session would survive sign-out.
  const { name: _base, ...options } = sessionCookieOptions(audience, readPublicEnv());
  void _base;
  for (const cookie of store.getAll()) {
    if (!isSessionCookieName(cookie.name, audience)) continue;
    store.set(cookie.name, "", { ...options, maxAge: 0 });
  }
}
