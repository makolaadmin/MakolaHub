import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";

/** SHA-256 of the client address, for throttling; the address itself is never stored. */
export async function clientIpHash(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
  return ip ? createHash("sha256").update(ip).digest("hex") : null;
}

/** SHA-256 of a normalised email address, for throttling; the address itself is never stored. */
export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/** The path and query the browser asked for, before the proxy's rewrite. */
export async function requestPath(): Promise<string> {
  return (await headers()).get("x-makola-path") ?? "/";
}

/** Waits until at least `ms` have passed since `started`, so responses do not leak timing. */
export async function padResponse(started: number, ms: number): Promise<void> {
  const remaining = ms - (Date.now() - started);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}
