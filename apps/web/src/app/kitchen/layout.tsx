import { connection } from "next/server";
import type { Metadata, Viewport } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/brand.css";
import "@makola/ui/tokens/pos.css";
import { barlow, figtree, inter } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Kitchen",
};

export const viewport: Viewport = {
  themeColor: "#b11111",
};

// The landing page's frame and themes, as on the Store (ADR-105). The dish cards and the
// Deli wordmark are the till's own, so the POS theme and its fonts load too.
export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={`theme-brand ${figtree.variable} ${inter.variable} ${barlow.variable}`}>
      <body className="theme-storefront">{children}</body>
    </html>
  );
}
