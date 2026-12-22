import type { Metadata } from "next";

/**
 * Tab icon shared by every app: the Makola "M" mark from the landing logo. It lives
 * under /media so the proxy passes it through unchanged on every host (DOMAIN §2).
 */
export const icons: Metadata["icons"] = { icon: { url: "/media/brand/icon.svg", type: "image/svg+xml" } };
