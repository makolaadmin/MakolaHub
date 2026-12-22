import type { Metadata } from "next";
import { getAppUrl } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { DevicesManager, type DeviceRow } from "@/components/admin/devices/DevicesManager";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Devices · Makola Admin" };

/** Admin → Printers and devices (M2.6, admin.location): the location's POS tills; printers arrive in Phase 3b.
    Kitchen screens are managed only on Kitchen displays (owner request, 2026-12-22). */
export default async function DevicesPage() {
  const { context, instances } = await requireWorkspace("admin.location");
  const locationId = instances[0]!.location_id!;

  const [devices, access, location] = await Promise.all([
    context.client.rpc("list_devices", { p_location_id: locationId }),
    context.client.rpc("my_access"),
    context.client.schema("public").from("locations").select("timezone").eq("id", locationId).maybeSingle(),
  ]);

  const outletsWithPermissions = ((access.data as { outlets?: { location_id: string; permissions: string[] }[] } | null)
    ?.outlets ?? []) as { location_id: string; permissions: string[] }[];
  const canManage = outletsWithPermissions.some(
    (o) => o.location_id === locationId && o.permissions.includes("devices.manage"),
  );

  return (
    <AdminShell context={context}>
      <DevicesManager
        locationId={locationId}
        devices={(devices.data as unknown as DeviceRow[] | null) ?? []}
        canManage={canManage}
        timeZone={location.data?.timezone ?? "UTC"}
        pairUrls={{ kds_display: getAppUrl("admin", "/kds/pair"), pos_terminal: getAppUrl("pos", "/pair") }}
      />
    </AdminShell>
  );
}
