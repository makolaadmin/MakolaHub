import { connection } from "next/server";
import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import "@makola/ui/tokens/pos.css";
import { barlow, figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";
import styles from "./layout.module.css";

export const metadata: Metadata = {
  icons,
  title: "Makola POS",
  robots: { index: false, follow: false },
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Rendered per request, so the scripts carry this request's CSP nonce (ADR-077).
  await connection();
  return (
    <html lang="en" className={`${figtree.variable} ${barlow.variable}`}>
      <body className={`theme-pos ${styles.app}`} data-accent="red">
        {children}
      </body>
    </html>
  );
}
