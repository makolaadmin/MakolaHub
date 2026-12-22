import { APP_IDS, type AppId } from "./apps";
import { readPublicEnv, type PublicEnv } from "./env";
import { hostForApp } from "./resolve-app";

/** Origin of an app in the current environment, e.g. `http://kitchen.localhost:3000`. */
export function getAppOrigin(app: AppId, env: PublicEnv = readPublicEnv()): string {
  return `${env.scheme}://${hostForApp(app, env)}`;
}

/**
 * Absolute URL of a page in another app. Cross-app links are plain `<a href>`
 * (a full page load); `next/link` is only for links within one app.
 */
export function getAppUrl(app: AppId, path = "/", env: PublicEnv = readPublicEnv()): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error(`getAppUrl: path must be a relative path starting with "/" (got ${JSON.stringify(path)})`);
  }
  return `${getAppOrigin(app, env)}${path}`;
}

/** The registry's origins for the current environment (used by future cross-app allowlists). */
export function trustedOrigins(env: PublicEnv = readPublicEnv()): string[] {
  return APP_IDS.map((app) => getAppOrigin(app, env));
}
