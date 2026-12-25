import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { getAppOrigin } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { LabelSheets } from "@/components/admin/assets/LabelSheets";
import { isUuid, parseAssetQuery } from "@/lib/admin/assets";
import { MAX_LABELS } from "@/lib/admin/asset-checks";
import { loadLabels } from "@/lib/admin/asset-checks-server";
import { assetLocation, loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Labels · Makola Admin" };

/**
 * Asset labels (ADR-128): for the assets named in `?id=` (one asset's own page), or else for
 * the register as it is filtered (the same address as the register). Anyone who sees the
 * assets may print their labels; a label holds only the tag, the name and the business.
 */
export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context, instances } = await requireWorkspace("admin.assets");
  const params = await searchParams;
  const locationId = assetLocation(instances, typeof params.location === "string" ? params.location : null);
  if (!locationId) forbidden();
  const ids = [params.id ?? []].flat().filter(isUuid);
  const query = parseAssetQuery(params);
  const [setup, labels] = await Promise.all([
    loadAssetSetup(context.client, locationId),
    loadLabels(context.client, locationId, ids.length ? { ids } : { query }),
  ]);
  if (!setup.ok && setup.reason === "forbidden") forbidden();
  const back = ids.length === 1 ? `/assets/${ids[0]}` : `/assets${registerSearch(params)}`;

  return (
    <AdminShell context={context} canvas>
      {setup.ok && labels.ok ? (
        <LabelSheets
          labels={labels.value}
          adminOrigin={getAppOrigin("admin")}
          business={["Makola", setup.value.location.name].filter(Boolean).join(" · ")}
          backHref={back}
          cut={labels.value.length >= MAX_LABELS}
        />
      ) : (
        <Notice tone="bad">The labels could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}

/** The register's own address, so Back returns to the same filters. */
function registerSearch(params: Record<string, string | string[] | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== "id" && typeof value === "string" && value) search.set(key, value);
  }
  return search.size ? `?${search}` : "";
}
