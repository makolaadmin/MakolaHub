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
