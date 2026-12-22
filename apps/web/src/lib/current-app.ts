import "server-only";
import { headers } from "next/headers";
import { isAppId, readPublicEnv, resolveApp, type AppId } from "@makola/config";

/**
 * The app serving the current request. The proxy sets `x-makola-app`; this
 * re-resolves the Host header as defence in depth and requires both to agree.
 */
export async function getCurrentApp(): Promise<AppId> {
  const h = await headers();
  const fromProxy = h.get("x-makola-app");
  const trustForwarded = process.env.MAKOLA_TRUST_FORWARDED_HOST === "true";
  const host = (trustForwarded && h.get("x-forwarded-host")) || h.get("host");
  const resolved = resolveApp(host, readPublicEnv(), null);
  if (
    !fromProxy ||
    !isAppId(fromProxy) ||
    (resolved && resolved.app !== fromProxy && readPublicEnv().appEnv !== "preview")
  ) {
    throw new Error("Request reached the app without a valid host resolution");
  }
  return fromProxy;
}
