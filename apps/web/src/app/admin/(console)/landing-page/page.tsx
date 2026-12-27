import type { Metadata } from "next";
import "@makola/ui/tokens/storefront.css";
import "@makola/ui/tokens/brand.css";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { LandingManager } from "@/components/admin/landing/LandingManager";
import { requireWorkspace } from "@/lib/auth/staff";
import { landingCategories, landingPlaces, loadLanding } from "@/lib/landing/landing-server";

export const metadata: Metadata = { title: "Landing page · Makola Admin" };

/**
 * Admin → Administration → Landing page (ADR-149): the main site's words, pictures, links and
 * order. The admin only: admin.platform opens the page (with the authenticator code) and the
 * database checks every save again. The site's own styles are loaded for the small copy of the
 * page; they apply only inside its theme classes.
 */
export default async function LandingPageSettings() {
  const { context } = await requireWorkspace("admin.platform");
  const [landing, categories] = await Promise.all([loadLanding(), landingCategories()]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {/* Never the starting page in place of the real one: a save would seem to undo it. */}
        {landing && categories ? (
          <LandingManager landing={landing} categories={categories} places={landingPlaces()} />
        ) : (
          <>
            <header className={styles.productsHead}>
              <h1 className={styles.productsTitle}>Landing page</h1>
            </header>
            <Notice tone="bad">The landing page could not be loaded. Try again in a moment.</Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
