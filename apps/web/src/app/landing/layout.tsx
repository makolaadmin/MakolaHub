import { connection } from "next/server";
import type { Metadata, Viewport } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/brand.css";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Marketplace | Authentic African Groceries in Houston",
  description: "Makola Marketplace: authentic African groceries, fresh produce, meat, fish and bakery in Houston.",
};

export const viewport: Viewport = {
  themeColor: "#b11111",
};

export default async function LandingLayout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={`theme-brand ${figtree.variable}`}>
      <body className="theme-storefront">{children}</body>
    </html>
  );
}
