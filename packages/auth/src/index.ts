// @makola/auth: session cookies, redirect and origin safety (ADR-040, ADR-047;
// SECURITY §7). Framework-neutral; the Next.js glue lives in "@makola/auth/server".
export {
  CUSTOMER_COOKIE,
  STAFF_COOKIE,
  audienceForApp,
  isSessionCookieName,
  sessionCookieOptions,
  staffLoginDomain,
  isStaffLoginEmail,
  type SessionAudience,
  type SessionCookieOptions,
} from "./cookies";
export { safeNextPath } from "./next-path";
export { checkSameOrigin, isStaffOrigin, requestOrigin, type OriginCheck } from "./origin";
