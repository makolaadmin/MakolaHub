import "server-only";

/**
 * Cloudflare Turnstile on customer sign-in, sign-up, password reset and guest
 * checkout (G-5, ADR-077, ADR-081). On only when both keys are set. The widget runs
 * in Cloudflare's frame; the server checks its token here before it tries a
 * password, creates an account, sends a reset email or places a guest order.
 * Signed-in customers and staff never see it: staff sign-in is protected by its own
 * throttle and by CAPTCHA protection at Supabase Auth, which refuses any sign-in
 * that does not come from this server (packages/database/src/admin.ts).
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The public site key when Turnstile is on, else null (the widget then renders nothing). */
export function turnstileSiteKey(): string | null {
  const site = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  return site && secret ? site : null;
}

export type TurnstileResult = "ok" | "failed" | "unavailable";

/**
 * Checks a widget token with Cloudflare. Off → "ok". A missing or refused token →
 * "failed". Cloudflare unreachable → "unavailable": the caller refuses politely
 * rather than letting bots through while the check is down.
 */
export async function verifyTurnstile(token: FormDataEntryValue | null): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!turnstileSiteKey() || !secret) return "ok";
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return "failed";
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) return "unavailable";
    const result = (await response.json()) as { success?: boolean };
    return result.success === true ? "ok" : "failed";
  } catch {
    return "unavailable";
  }
}

/** Shown when the check fails or Cloudflare cannot be reached. */
export const TURNSTILE_MESSAGE = "We could not check that you are not a robot. Try again in a moment.";
