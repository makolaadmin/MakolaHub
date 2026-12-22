import { connection } from "next/server";
import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

/**
 * The holding page of an app that is not live in this deployment (roadmap M1.9,
 * `MAKOLA_LIVE_APPS`). Only the proxy rewrites to this tree; no URL reaches it.
 */
export const metadata: Metadata = {
  icons,
  title: "Makola Marketplace",
  robots: { index: false, follow: false },
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={figtree.variable}>
      <body>{children}</body>
    </html>
  );
}
