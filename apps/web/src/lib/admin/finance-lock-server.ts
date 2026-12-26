import "server-only";
import { getVerifiedClaims, type ApiClient } from "@makola/auth/server";
import { FINANCE_CODE_ENV, financeCodeMinutes, financeIsLocked, lastCodeAt } from "./finance-lock";

/**
 * Whether this request's session must enter a code before Finance opens (ADR-121), and for
 * how many minutes a code opens it. Read on every Finance page and action.
 */
export async function financeLock(client: ApiClient): Promise<{ locked: boolean; minutes: number }> {
  const minutes = financeCodeMinutes(process.env[FINANCE_CODE_ENV]);
  if (minutes === 0) return { locked: false, minutes };
  const claims = await getVerifiedClaims(client);
  return { locked: financeIsLocked(minutes, lastCodeAt(claims), Math.floor(Date.now() / 1000)), minutes };
}

/** Why a code was refused, with the field it is about. */
export interface CodeRefusal {
  readonly ok: false;
  readonly error: string;
  readonly field: "code";
}

/**
 * Checks a code from the caller's own authenticator app against their own session
 * (`challengeAndVerify`). A good code stamps the session's `amr`, which is what opens
 * Finance and Reports for the window (ADR-121). It proves who is at the keyboard and
 * grants nothing the session could not already open. Null when the code is good.
 */
export async function verifyAuthenticatorCode(client: ApiClient, code: string): Promise<CodeRefusal | null> {
  const digits = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return { ok: false, error: "Enter the 6-digit code", field: "code" };
  const { data: factors } = await client.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (!factor) {
    return { ok: false, error: "Your authenticator was reset. Sign out and in again to set it up.", field: "code" };
  }
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: digits });
  return error ? { ok: false, error: "That code is not valid", field: "code" } : null;
}
