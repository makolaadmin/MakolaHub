import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readPublicEnv } from "@makola/config";
import { isStaffLoginEmail, safeNextPath } from "@makola/auth";
import { clearSessionCookies, createSessionClient } from "@makola/auth/server";

/** Second half of "Continue with Google" (ADR-055); the button is in ./google.ts. */

export const NEXT_COOKIE = "mk-oauth-next";
export const FAILED = "/sign-in?google=failed";

/** Server-only switch: on once Supabase Auth holds the Google OAuth credentials. */
export function googleSignInEnabled(): boolean {
  return process.env.MAKOLA_GOOGLE_SIGN_IN === "true";
}

/** GET /auth/callback on a customer site: trade the one-time code for a session. */
export async function finishGoogleSignIn(request: Request): Promise<never> {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const store = await cookies();
  const next = safeNextPath(store.get(NEXT_COOKIE)?.value ?? null);
  store.delete(NEXT_COOKIE);
  if (!googleSignInEnabled() || !code || params.has("error")) redirect(FAILED);

  const client = await createSessionClient("customer");
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session) redirect(FAILED);
  // A staff account never gets a customer session (SECURITY §7), Google or not.
  const email = data.user?.email ?? "";
  if (data.user?.app_metadata?.account_type === "staff" || isStaffLoginEmail(email, readPublicEnv())) {
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    await clearSessionCookies("customer");
    redirect(FAILED);
  }
  redirect(next ?? "/account");
}
