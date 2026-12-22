/** Hosts under test, derived the same way as @makola/config (DOMAIN §2). */
// Development runs on localtest.me (DOMAIN §3.8, R-30): Chrome refuses a Domain=localhost
// cookie, so the customer session could not be shared across *.localhost.
export const ROOT = process.env.MAKOLA_E2E_ROOT ?? "localtest.me:3000";
/** True when the tests run against a server on this machine. */
export const IS_LOCAL = /^(localhost|localtest\.me)(:\d+)?$/.test(ROOT);
export const SCHEME = process.env.MAKOLA_E2E_SCHEME ?? "http";

export const origin = (subdomain: string | null) => `${SCHEME}://${subdomain ? `${subdomain}.` : ""}${ROOT}`;

/** A fixed moment for screenshots: Wednesday 16 December 2026, 2:00 PM in Houston (store open). */
export const FIXED_TIME = new Date("2026-12-16T20:00:00Z");
