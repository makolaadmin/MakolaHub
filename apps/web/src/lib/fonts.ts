import { Barlow_Condensed, Figtree, Inter } from "next/font/google";

// Self-hosted at build time by next/font (UI_UX §2). Admin and the customer sites
// use Figtree; the POS uses Inter with Barlow Condensed for tiles and totals.
export const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
export const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const barlow = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});
