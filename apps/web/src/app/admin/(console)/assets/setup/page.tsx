import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { AssetSetupView, type SetupTab } from "@/components/admin/assets/AssetSetupView";
import { assetLocation, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Places and categories · Makola Admin" };

const TABS: readonly SetupTab[] = ["places", "categories"];

/** The places and categories the register is organised by (ADR-108). */
export default async function AssetSetupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace("admin.assets");
  const params = await searchParams;
  const locationId = assetLocation(instances);
  if (!locationId) forbidden();
  const setup = await loadAssetSetup(context.client, locationId);
  if (!setup.ok && setup.reason === "forbidden") forbidden();
  const tab = TABS.find((t) => t === params.tab) ?? "places";

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {setup.ok ? (
          <AssetSetupView setup={setup.value} tab={tab} />
        ) : (
          <Notice tone="bad">This page could not be loaded. Try again in a moment.</Notice>
        )}
      </div>
    </AdminShell>
  );
}
