import type { Metadata } from "next";

/**
 * Tab and home-screen icons shared by every app: the Makola logo, made from
 * `logo-white.png` (UI_UX §5.2). They live under /media so the proxy passes them
 * through unchanged on every host (DOMAIN §2).
 */
export const icons: Metadata["icons"] = {
  icon: [
    { url: "/media/brand/icon-32.png", type: "image/png", sizes: "32x32" },
    { url: "/media/brand/icon-192.png", type: "image/png", sizes: "192x192" },
  ],
  apple: { url: "/media/brand/logo-mark.png", type: "image/png", sizes: "192x192" },
};
