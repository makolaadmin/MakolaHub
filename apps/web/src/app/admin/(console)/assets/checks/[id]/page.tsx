import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { RoomCheck } from "@/components/admin/assets/RoomCheck";
import { isUuid } from "@/lib/admin/assets";
import { loadCheck } from "@/lib/admin/asset-checks-server";
import { loadAssetSetup } from "@/lib/admin/assets-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Room check · Makola Admin" };

/**
 * One room check (ADR-108 A3, ADR-128). The database answers "not found" for a check the
 * person may not see. The page's CSP lets the label reader's WebAssembly run (csp.ts).
 */
export default async function RoomCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { context } = await requireWorkspace("admin.assets");
  const check = await loadCheck(context.client, id);
  if (!check.ok) {
    if (check.reason === "not_found") notFound();
    if (check.reason === "forbidden") forbidden();
  }
  const setup = check.ok ? await loadAssetSetup(context.client, check.value.locationId) : null;

  return (
    <AdminShell context={context} canvas>
      {check.ok && setup?.ok ? (
        <RoomCheck key={check.value.id} initial={check.value} timeZone={setup.value.location.timeZone} />
      ) : (
        <Notice tone="bad">This room check could not be loaded. Try again in a moment.</Notice>
      )}
    </AdminShell>
  );
}
