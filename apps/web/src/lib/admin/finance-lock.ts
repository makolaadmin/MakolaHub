/**
 * Finance's own code (ADR-121): when MAKOLA_FINANCE_CODE_MINUTES is set, Finance opens only
 * for that many minutes after the admin enters a code from the authenticator app. Unset, empty
 * or 0: no lock, and Finance opens with the session's own two-step sign-in. Anything else is
 * refused, never read as "no lock" (MAK-047): the server environment check stops startup, and
 * this reader throws if it is reached anyway.
 */

/** The environment variable, server only. */
export const FINANCE_CODE_ENV = "MAKOLA_FINANCE_CODE_MINUTES";

/** At most 12 hours, the staff session's own cap (ADR-047). */
export const MAX_FINANCE_CODE_MINUTES = 720;

/** The window in minutes, or 0 for no lock. */
export function financeCodeMinutes(value: string | undefined): number {
  const v = (value ?? "").trim();
  if (v === "") return 0;
  if (!/^\d{1,6}$/.test(v)) throw new Error(`${FINANCE_CODE_ENV} must be a whole number of minutes`);
  return Math.min(Number(v), MAX_FINANCE_CODE_MINUTES);
}

/** When the session last had an authenticator code verified, in seconds, from the token's `amr`. */
export function lastCodeAt(claims: unknown): number | null {
  const amr = (claims as { amr?: unknown } | null)?.amr;
  if (!Array.isArray(amr)) return null;
  let last: number | null = null;
  for (const entry of amr) {
    const e = entry as { method?: unknown; timestamp?: unknown } | null;
    if (e?.method !== "totp") continue;
    const at = Number(e.timestamp);
    if (Number.isFinite(at) && at > 0 && (last === null || at > last)) last = at;
  }
  return last;
}

/** Whether Finance asks for a code now; `nowSeconds` is the server's clock. */
export function financeIsLocked(minutes: number, lastAt: number | null, nowSeconds: number): boolean {
  if (minutes <= 0) return false;
  if (lastAt === null) return true;
  return nowSeconds - lastAt > minutes * 60;
}
