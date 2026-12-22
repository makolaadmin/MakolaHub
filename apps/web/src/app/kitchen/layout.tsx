import { connection } from "next/server";
import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/pos.css";
import { barlow, figtree, inter } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Kitchen",
};

// The Kitchen menu is the register layout (ADR-049): the sidebar uses the
// storefront theme and the register area the POS theme, so both fonts load.
export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={`${figtree.variable} ${inter.variable} ${barlow.variable}`}>
      <body className="theme-storefront">{children}</body>
    </html>
  );
}
