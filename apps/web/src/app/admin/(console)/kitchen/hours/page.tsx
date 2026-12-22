import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { OpeningHours } from "@/components/admin/settings/OpeningHours";
import { getLocationDetails } from "@/lib/admin/location-details-server";
import { kitchenOutletSettings } from "@/lib/admin/outlet-settings-server";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Business · Makola Admin" };

/**
 * Admin → Business (M3.1, ADR-066, ADR-075): the Kitchen's opening hours and
 * special days, with the location's contact, address and time zone beside them.
 */
export default async function BusinessDetailsPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const settings = await kitchenOutletSettings(context.client, instances);
  const details = settings ? await getLocationDetails(context.client, settings.division_location_id) : null;
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <OpeningHours settings={settings} details={details} />
      ) : (
        <Notice tone="warn">The Kitchen&apos;s business details are not available to you.</Notice>
      )}
    </AdminShell>
  );
}
