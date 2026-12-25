import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { AssetEditor } from "@/components/admin/assets/AssetEditor";
import { assetLocation, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Add an asset · Makola Admin" };

/** Add an asset (ADR-108): assets.edit at the location; the database checks it again. */
export default async function NewAssetPage() {
  const { context, instances } = await requireWorkspace("admin.assets");
  const locationId = assetLocation(instances);
  if (!locationId) forbidden();
  const setup = await loadAssetSetup(context.client, locationId);
  if (setup.ok && !setup.value.can.edit) forbidden();

  return (
    <AdminShell context={context} canvas>
      {setup.ok ? (
        <AssetEditor setup={setup.value} asset={null} />
      ) : (
        <Notice tone="bad">This page could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
