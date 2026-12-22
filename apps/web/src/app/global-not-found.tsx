import type { Metadata } from "next";
import "@makola/ui/tokens/base.css";
import type { AppId } from "@makola/config";
import { NotFound } from "@/components/not-found/NotFound";
import { getCurrentApp } from "@/lib/current-app";
import { figtree } from "@/lib/fonts";
import { icons } from "@/lib/metadata";

export const metadata: Metadata = {
  icons,
  title: "Page not found",
  robots: { index: false },
};

/** Unmatched URLs on any host. Shows no app content, only links home. */
export default async function GlobalNotFound() {
  let app: AppId | null = null;
  try {
    app = await getCurrentApp();
  } catch {
    // No resolved host: the generic page.
  }
  return (
    <html lang="en" className={figtree.variable}>
      <body>
        <NotFound app={app} />
      </body>
    </html>
  );
}
