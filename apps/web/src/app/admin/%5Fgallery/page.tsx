import type { Metadata } from "next";
import { Barlow_Condensed, Figtree, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import "@makola/ui/tokens/admin.css";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/pos.css";
import { Gallery } from "./Gallery";

// Self-hosted at build time by next/font. Each design language's layout will load
// its own fonts (M2.1, M2.3, M2.7); the gallery shows all of them.
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const barlow = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Component gallery · Makola",
};

/**
 * The UI component gallery (M1.7), at admin.<root>/_gallery. Development and
 * staging only: production answers 404. It holds demo content and no data.
 */
export default async function GalleryPage() {
  await connection(); // decided per request, from the runtime environment
  if (process.env.MAKOLA_APP_ENV === "production") notFound();
  return (
    <div className={`${figtree.variable} ${inter.variable} ${barlow.variable}`}>
      <Gallery />
    </div>
  );
}
