import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { RoomChecksView } from "@/components/admin/assets/RoomChecksView";
import { loadCheckList } from "@/lib/admin/asset-checks-server";
import { assetLocation, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Room checks · Makola Admin" };

/** Room checks (ADR-108 A3, ADR-128): those going on and those that ended, at one location. */
export default async function RoomChecksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace("admin.assets");
  const params = await searchParams;
  const locationId = assetLocation(instances, typeof params.location === "string" ? params.location : null);
  if (!locationId) forbidden();
  const [setup, checks] = await Promise.all([
    loadAssetSetup(context.client, locationId),
    loadCheckList(context.client, locationId),
  ]);
  if ((!setup.ok && setup.reason === "forbidden") || (!checks.ok && checks.reason === "forbidden")) forbidden();

  return (
    <AdminShell context={context} canvas>
      {setup.ok && checks.ok ? (
        <RoomChecksView setup={setup.value} checks={checks.value} />
      ) : (
        <Notice tone="bad">The room checks could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
