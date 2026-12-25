export type Side = "order" | "checkout";

/** The side the cashier chose since signing in. A choice of view, never a secret; the page reads it on the server. */
export const SIDE_COOKIE = "mk-till-side";

/**
 * Which side the till opens on (ADR-097): the one set in Admin -> Devices, until the cashier
 * switches. Their choice lasts for this sign-in (a reload keeps it) and ends when Admin changes the
 * till's side; `stay` names both.
 */
export function openingSide(cookie: string | undefined, stay: string, opensOn: Side): Side {
  const [side, of] = cookie?.split(".") ?? [];
  return of === stay && (side === "order" || side === "checkout") ? side : opensOn;
}

export const sideCookie = (side: Side, stay: string) => `${side}.${stay}`;
