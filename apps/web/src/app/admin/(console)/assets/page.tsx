import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { FlashOnce } from "@/components/admin/AdminFlash";
import { AdminShell } from "@/components/admin/AdminShell";
import styles from "@/components/admin/admin.module.css";
import { AssetsView } from "@/components/admin/assets/AssetsView";
import { parseAssetQuery } from "@/lib/admin/assets";
import { assetLocation, loadAssetList, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Assets · Makola Admin" };

/**
 * Admin → Facilities → Assets (ADR-108): the equipment and property of a location, one
 * entry for a single thing or a group of identical pieces. What it shows, the search, the
 * filters, the sort and the page live in the address; the database filters and counts, and
 * leaves costs out for those without assets.costs.
 */
export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace("admin.assets");
  const params = await searchParams;
  const locationId = assetLocation(instances, typeof params.location === "string" ? params.location : null);
  if (!locationId) forbidden();
  const query = parseAssetQuery(params);
  const [setup, list] = await Promise.all([
    loadAssetSetup(context.client, locationId),
    loadAssetList(context.client, locationId, query),
  ]);
  if (!setup.ok && setup.reason === "forbidden") forbidden();

  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        {/* An asset's page returns here after deleting it (ADR-129). */}
        {params.deleted === "1" ? <FlashOnce message="The asset was deleted." /> : null}
        {setup.ok && list.ok ? (
          <AssetsView setup={setup.value} list={list.value} query={query} />
        ) : (
          <>
            <h1 className={styles.productsTitle}>Assets</h1>
            <Notice tone="bad">The assets could not be loaded. Try again in a moment.</Notice>
          </>
        )}
      </div>
    </AdminShell>
  );
}
