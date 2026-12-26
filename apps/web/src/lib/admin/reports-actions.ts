"use server";

import { requireWorkspace } from "@/lib/auth/staff";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import { verifyAuthenticatorCode } from "./finance-lock-server";

/**
 * Reports' code card (ADR-121, amended 2026-12-26): Reports locks with Finance. Its managers
 * hold `reports.view` but not `admin.platform`, so they cannot use `unlockFinance`. This takes
 * the same code against the caller's own session and opens only what that session could already
 * open: the database still checks `reports.view` (and `finance.manage` for Finance) on every row.
 */
export async function unlockReports(input: { code: string }): Promise<{ ok: boolean; error?: string }> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const refusal = await verifyAuthenticatorCode(context.client, input.code);
  return refusal ?? { ok: true };
}
