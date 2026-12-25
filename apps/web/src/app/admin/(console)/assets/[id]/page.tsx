import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { AssetDetail } from "@/components/admin/assets/AssetDetail";
import { isUuid } from "@/lib/admin/assets";
import { loadAsset, loadAssetHistory, loadAssetSetup, signedLinks } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Asset · Makola Admin" };

/**
 * One asset (ADR-108). The database answers "not found" for an asset the person may not see,
 * so another location's assets do not show that they exist.
 */
export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { context } = await requireWorkspace("admin.assets");
  const [asset, history] = await Promise.all([loadAsset(context.client, id), loadAssetHistory(context.client, id)]);
  if (!asset.ok) {
    if (asset.reason === "not_found") notFound();
    if (asset.reason === "forbidden") forbidden();
  }
  const setup = asset.ok ? await loadAssetSetup(context.client, asset.value.where.locationId) : null;
  const links = asset.ok
    ? await signedLinks(context.client, [
        ...(asset.value.photoPath ? [asset.value.photoPath] : []),
        ...asset.value.files.map((f) => f.path),
      ])
    : {};

  return (
    <AdminShell context={context} canvas>
      {asset.ok && setup?.ok && history.ok ? (
        <AssetDetail
          asset={asset.value}
          setup={setup.value}
          history={history.value}
          photoUrl={asset.value.photoPath ? (links[asset.value.photoPath] ?? null) : null}
          fileUrls={links}
        />
      ) : (
        <Notice tone="bad">This asset could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
