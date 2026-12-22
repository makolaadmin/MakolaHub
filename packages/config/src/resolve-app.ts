import { APPS, isAppId, type AppId } from "./apps";
import type { PublicEnv } from "./env";

export interface ResolvedApp {
  readonly app: AppId;
  /** The normalised host that matched (lower case, no trailing dot, port kept). */
  readonly host: string;
}

const HOST_PATTERN = /^[a-z0-9.-]+(:\d{1,5})?$/;

export function normaliseHost(rawHost: string | null | undefined): string | null {
  if (!rawHost) return null;
  const host = rawHost
    .trim()
    .toLowerCase()
    .replace(/\.(?=(:\d+)?$)/, "");
  return HOST_PATTERN.test(host) ? host : null;
}

export function hostForApp(app: AppId, env: Pick<PublicEnv, "rootDomain">): string {
  const subdomain = APPS[app].subdomain;
  return subdomain ? `${subdomain}.${env.rootDomain}` : env.rootDomain;
}

/**
 * Maps a Host header to an app by exact comparison with hosts derived from the
 * registry and the configured root domain, never with patterns from the request.
 *
 * Preview deployments (`*.vercel.app`) have no subdomains, so in the `preview`
 * environment only, an app chosen through the `mk_preview_app` cookie is accepted
 * (DOMAIN §7.5). This path never runs in production.
 */
export function resolveApp(
  rawHost: string | null | undefined,
  env: PublicEnv,
  previewApp?: string | null,
): ResolvedApp | null {
  const host = normaliseHost(rawHost);
  if (!host) return null;
  for (const app of Object.keys(APPS) as AppId[]) {
    if (host === hostForApp(app, env)) return { app, host };
  }
  if (env.appEnv === "preview" && /^[a-z0-9-]+\.vercel\.app$/.test(host)) {
    const app = previewApp && isAppId(previewApp) ? previewApp : "landing";
    return { app, host };
  }
  return null;
}
