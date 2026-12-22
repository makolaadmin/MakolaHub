"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAppUrl, readPublicEnv } from "@makola/config";
import { safeNextPath } from "@makola/auth";
import { createSessionClient } from "@makola/auth/server";
import { currentCustomerApp } from "./customer";
import { FAILED, googleSignInEnabled, NEXT_COOKIE } from "./google-callback";

/**
 * Customer "Continue with Google" (ADR-055). Supabase Auth runs the OAuth flow with
 * PKCE: the code verifier waits in an HttpOnly `mk-cust-code-verifier` cookie and
 * the session lands in the customer cookie, never in a URL or the browser's storage.
 * Staff accounts are refused here exactly as on the password sign-in.
 */

/** The button: asks Supabase for Google's consent URL and sends the browser there. */
export async function startGoogleSignIn(form: FormData): Promise<void> {
  if (!googleSignInEnabled()) redirect("/sign-in");
  const app = await currentCustomerApp();
  const next = safeNextPath(form.get("next"));
  const client = await createSessionClient("customer");
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: getAppUrl(app, "/auth/callback"), skipBrowserRedirect: true },
  });
  if (error || !data.url) redirect(FAILED);
  const store = await cookies();
  if (next) {
    // Host-only and short-lived: where to go after the callback on this same site.
    store.set(NEXT_COOKIE, next, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
      secure: readPublicEnv().scheme === "https",
    });
  } else {
    store.delete(NEXT_COOKIE);
  }
  redirect(data.url);
}
