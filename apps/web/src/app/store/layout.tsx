import { connection } from "next/server";
import type { Metadata, Viewport } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/brand.css";
import { SmoothSelects } from "@makola/ui";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Store | African groceries in Houston",
  description: "Makola Store: African groceries for pickup in Houston. Pantry staples, snacks, drinks, meat and fish.",
};

export const viewport: Viewport = {
  themeColor: "#b11111",
};

// The landing page's frame and themes (ADR-101, amending ADR-084).
export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={`theme-brand ${figtree.variable}`}>
      <body className="theme-storefront">
        <SmoothSelects />
        {children}
      </body>
    </html>
  );
}
