export type Side = "order" | "checkout";

/** Which side the till was left on. A choice of view, never a secret; the page reads it on the server. */
export const SIDE_COOKIE = "mk-till-side";
