import "server-only";

/**
 * Cloudflare Turnstile on customer sign-up and guest checkout (G-5, ADR-077). Built
 * ready and switched off: it is on only when both keys are set, like card payment.
 * The widget runs in Cloudflare's frame; the server checks its token here before it
 * creates an account or a guest order. Signed-in customers and staff never see it.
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
