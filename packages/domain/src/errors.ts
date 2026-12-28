/**
 * Error codes raised by the database (`api.*` functions) and the server. Functions
 * raise `MAKOLA_<CODE>` as the exception message prefix; the UI maps codes to copy.
 * A code is added here in the same change as the SQL that raises it.
 */
export const ERROR_CODES = [
  "FORBIDDEN",
  "INVALID_INPUT",
  "INVALID_SCOPE",
  "IMMUTABLE",
  "RATE_LIMITED",
  "STALE",
  "TRANSITION_NOT_ALLOWED",
  "UNDO_WINDOW_PASSED",
  "PRICE_CHANGED",
  "PRICE_MISSING",
  "CODE_TAKEN",
  "OUT_OF_STOCK",
  "ITEM_UNAVAILABLE",
  "OUTLET_CLOSED",
  "PAYMENT_REQUIRED",
  "IDEMPOTENCY_CONFLICT",
  "DEVICE_UNAUTHORIZED",
  "DEVICE_REVOKED",
  "PAIRING_CODE_INVALID",
  "BRIDGE_UPGRADE_REQUIRED",
  "LEASE_LOST",
  "JOB_NOT_FOUND",
  "NO_ROUTE",
  "MFA_REQUIRED",
  "HANDOFF_INVALID",
  "APPROVAL_INVALID",
  "APPROVAL_REQUIRED",
  "POS_LOCKED",
  /** Nobody is signed in at the stock tablet, or it sat idle: the PIN again (ADR-156). */
  "TABLET_LOCKED",
  /** A row the caller named no longer exists (an option group or option, ADR-067). */
  "NOT_FOUND",
  /** A refund needs an authenticator code verified within five minutes (ADR-074). */
  "STEP_UP_REQUIRED",
  /** Something the server or database needs is not set up (card payment, ADR-074). */
  "NOT_CONFIGURED",
  /** A deployment changed a row another deployment owns (single writer, ADR-045, ADR-076). */
  "NOT_OWNER",
  /** A promo code or points the order cannot use; the message says why (ADR-079). */
  "CODE_REJECTED",
  /** A name already used where it must be unique, such as an asset's service plan (ADR-108). */
  "CONFLICT",
  /** A row something else still names, so it is kept, such as a supplier with deliveries (ADR-126). */
  "IN_USE",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const known = new Set<string>(ERROR_CODES);

/** Reads the code from a database error message such as "MAKOLA_STALE: group 1042-K is at version 7". */
export function makolaErrorCode(message: string | null | undefined): ErrorCode | null {
  const match = /^MAKOLA_([A-Z_]+)\b/.exec(message ?? "");
  return match && known.has(match[1]!) ? (match[1] as ErrorCode) : null;
}

/**
 * The words for MAKOLA_NOT_OWNER (ADR-133): every row has one owner, the online system or
 * a location's shop server, and only the owner changes it. Null for any other error.
 */
export function notOwnerMessage(message: string | null | undefined): string | null {
  if (makolaErrorCode(message) !== "NOT_OWNER") return null;
  return /the cloud/.test(message ?? "")
    ? "This is changed in the online Admin, not on the shop server."
    : "The shop's own server holds this now. Make the change at the shop.";
}
