import "server-only";
import { cookies } from "next/headers";
import { readPublicEnv } from "@makola/config";
import { makolaErrorCode } from "@makola/domain";
import { createDeviceClient } from "@makola/auth/server";
import { toTabletState, type TabletState } from "./tablet";

/**
 * The stock tablet's two cookies (ADR-156), both HttpOnly and only for /tablet: `mk-tablet` is
 * the paired tablet's device token, `mk-tablet-in` the person at it. The browser sees neither;
 * the database judges both on every call.
 */
export const TABLET_COOKIE = "mk-tablet";
export const PERSON_COOKIE = "mk-tablet-in";

const settings = () => ({
  httpOnly: true,
  secure: readPublicEnv().scheme === "https",
  sameSite: "strict" as const,
  path: "/tablet",
});

export async function setTabletCookie(token: string) {
  (await cookies()).set(TABLET_COOKIE, token, { ...settings(), maxAge: 400 * 24 * 60 * 60 });
}

/** Gone with the browser; the database ends it after 12 hours, or 5 idle minutes. */
export async function setPersonCookie(secret: string) {
  (await cookies()).set(PERSON_COOKIE, secret, settings());
}

export async function clearTabletCookies(which: readonly string[] = [TABLET_COOKIE, PERSON_COOKIE]) {
  const jar = await cookies();
  for (const name of which) jar.set(name, "", { ...settings(), maxAge: 0 });
}

/** The tablet's client: its token, and the session of whoever is at it. Null when it is not paired. */
export async function tabletClient() {
  const jar = await cookies();
  const token = jar.get(TABLET_COOKIE)?.value;
  return token ? createDeviceClient(token, jar.get(PERSON_COOKIE)?.value) : null;
}

export type TabletRead =
  | { readonly kind: "ready"; readonly state: TabletState; readonly raw: unknown; readonly rotateDue: boolean }
  | { readonly kind: "unpaired" | "revoked" | "error" };

export async function readTablet(): Promise<TabletRead> {
  const client = await tabletClient();
  if (!client) return { kind: "unpaired" };
  const { data, error } = await client.rpc("tablet_state");
  if (error) {
    const code = makolaErrorCode(error.message);
    // A token of another kind of device is no tablet's.
    if (code === "DEVICE_UNAUTHORIZED" || code === "FORBIDDEN") return { kind: "unpaired" };
    return { kind: code === "DEVICE_REVOKED" ? "revoked" : "error" };
  }
  return {
    kind: "ready",
    state: toTabletState(data),
    raw: data,
    rotateDue: (data as { rotate_due?: boolean } | null)?.rotate_due === true,
  };
}
