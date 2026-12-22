import { connection } from "next/server";
import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/storefront.css";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Store",
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={figtree.variable}>
      <body className="theme-storefront">{children}</body>
    </html>
  );
}
