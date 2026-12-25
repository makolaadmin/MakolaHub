import type { Metadata } from "next";
import { forbidden, notFound, redirect } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { AssetEditor } from "@/components/admin/assets/AssetEditor";
import { isUuid } from "@/lib/admin/assets";
import { loadAsset, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Edit asset · Makola Admin" };

/** Change an asset's details (ADR-108); a retired one is brought back first. */
export default async function EditAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { context } = await requireWorkspace("admin.assets");
  const asset = await loadAsset(context.client, id);
  if (!asset.ok) {
    if (asset.reason === "not_found") notFound();
    if (asset.reason === "forbidden") forbidden();
  }
  if (asset.ok && !asset.value.can.edit) {
    if (asset.value.status === "retired") redirect(`/assets/${id}`);
    forbidden();
  }
  const setup = asset.ok ? await loadAssetSetup(context.client, asset.value.where.locationId) : null;

  return (
    <AdminShell context={context} canvas>
      {asset.ok && setup?.ok ? (
        <AssetEditor setup={setup.value} asset={asset.value} />
      ) : (
        <Notice tone="bad">This asset could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
