import { connection } from "next/server";
import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/admin.css";
import { SmoothSelects } from "@makola/ui";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Makola Admin",
  robots: { index: false, follow: false },
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={figtree.variable}>
      <body className="theme-admin">
        <SmoothSelects />
        {children}
      </body>
    </html>
  );
}
