import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { MaintenanceView } from "@/components/admin/assets/MaintenanceView";
import { parseMaintenanceQuery } from "@/lib/admin/assets";
import { assetLocation, loadAssetSetup, loadMaintenanceList } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Maintenance · Makola Admin" };

/**
 * Admin → Facilities → Maintenance (ADR-108 A2): service plans due within 30 days or late,
 * assets in repair, the log of repairs and services, and every plan. Part of the Assets
 * workspace: whoever sees assets sees this; managers log and plan from it.
 */
export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace("admin.assets");
  const params = await searchParams;
  const locationId = assetLocation(instances, typeof params.location === "string" ? params.location : null);
  if (!locationId) forbidden();
  const query = parseMaintenanceQuery(params);
  const [setup, list] = await Promise.all([
    loadAssetSetup(context.client, locationId),
    loadMaintenanceList(context.client, locationId, query),
  ]);
  if (!setup.ok && setup.reason === "forbidden") forbidden();

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {setup.ok && list.ok ? (
          <MaintenanceView setup={setup.value} list={list.value} query={query} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Maintenance</h1>
            <Notice tone="bad">Maintenance could not be loaded. Try again in a moment.</Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
