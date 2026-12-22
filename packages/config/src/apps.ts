/**
 * The application registry (ARCHITECTURE §4.1). It is the only place that knows
 * which subdomains exist. Nothing else in the codebase switches on hostnames.
 */

export type AppAudience = "customer" | "staff";
export type AppStatus = "live" | "reserved";
export type DivisionCode = "kitchen" | "store";

export interface AppDefinition {
  /** `null` for the apex (root) domain. */
  readonly subdomain: string | null;
  readonly status: AppStatus;
  /** Selects the session kind and cookie (ADR-040). */
  readonly audience: AppAudience;
  readonly division?: DivisionCode;
  readonly label: string;
}

export const APPS = {
  // The main site holds the shared customer account pages (ADR-051), so it is a
  // customer host: it reads the same parent-domain customer session as kitchen. and store.
  landing: { subdomain: null, status: "live", audience: "customer", label: "Makola Marketplace" },
  kitchen: { subdomain: "kitchen", status: "live", audience: "customer", division: "kitchen", label: "Makola Kitchen" },
  store: { subdomain: "store", status: "reserved", audience: "customer", division: "store", label: "Makola Store" },
  admin: { subdomain: "admin", status: "live", audience: "staff", label: "Makola Admin" },
  pos: { subdomain: "pos", status: "live", audience: "staff", label: "Makola POS" },
} as const satisfies Record<string, AppDefinition>;

export type AppId = keyof typeof APPS;

export const APP_IDS = Object.keys(APPS) as AppId[];

/**
 * Path segments that must never be used as an app id, because the proxy
 * passes them through without rewriting (static media, platform APIs, Next internals).
 */
export const RESERVED_PATH_SEGMENTS = ["media", "api", "_next", "__preview"] as const;

export function isAppId(value: string): value is AppId {
  return Object.prototype.hasOwnProperty.call(APPS, value);
}

export function getApp(app: AppId): AppDefinition {
  return APPS[app];
}
