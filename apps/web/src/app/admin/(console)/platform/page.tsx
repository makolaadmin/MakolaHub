import { Suspense } from "react";
import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { PaymentsCard, PaymentsCardLoading } from "@/components/admin/settings/PaymentsCard";
import { PlatformSettings } from "@/components/admin/settings/PlatformSettings";
import { getPlatformSettings } from "@/lib/admin/platform-settings-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Settings · Makola Admin" };

/**
 * Admin → Administration → Settings (ADR-107): what the Kitchen and the Store share. The
 * admin only: admin.platform opens the page (with the authenticator code) and the
 * database checks every save again.
 */
export default async function SettingsPage() {
  const { context } = await requireWorkspace("admin.platform");
  const settings = await getPlatformSettings(context.client);
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <PlatformSettings
          {...settings}
          payments={
            <Suspense fallback={<PaymentsCardLoading />}>
              <PaymentsCard client={context.client} timezone={settings.details.timezone} />
            </Suspense>
          }
        />
      ) : (
        <div className={styles.productsPage}>
          <header className={styles.productsHead}>
            <h1 className={styles.productsTitle}>Settings</h1>
          </header>
          <Notice tone="bad">The settings could not be loaded. Try again in a moment.</Notice>
        </div>
      )}
    </AdminShell>
  );
}
