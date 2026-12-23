import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { getAppUrl } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { Devices } from "@/components/admin/devices/Devices";
import { deviceScope, devicesInScope, type AccessOutlet } from "@/components/admin/devices/scope";
import type { DeviceRow, KitchenSettings } from "@/components/admin/devices/types";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Devices · Makola Admin" };

/**
 * Admin → Devices (ADR-091): every device of the location on one page, the tills and the
 * Kitchen displays, each manager seeing only what they may manage. Kitchen settings, which
 * every Kitchen display uses, open from here too (settings.edit to change). Admin never
 * shows the kitchen board: it runs only on a paired screen at admin.…/kds (ADR-059).
 */
export default async function DevicesPage() {
  const { context, instances } = await requireWorkspace("admin.location");
  const locationId = instances[0]!.location_id!;
  const db = context.client;

  const [access, outlets, location] = await Promise.all([
    db.rpc("my_access"),
    db
      .schema("public")
      .from("division_locations")
      .select("id, divisions!inner(name, code)")
      .eq("location_id", locationId)
      .eq("is_active", true)
      .eq("divisions.code", "kitchen"),
    db.schema("public").from("locations").select("timezone").eq("id", locationId).maybeSingle(),
  ]);

  const scope = deviceScope(
    ((access.data as { outlets?: AccessOutlet[] } | null)?.outlets ?? []) as AccessOutlet[],
    locationId,
    (outlets.data ?? []).map((o) => o.id),
  );
  if (!scope.all && scope.displayOutlets.size === 0) forbidden();

  const kitchens = (outlets.data ?? [])
    .filter((o) => scope.displayOutlets.has(o.id))
    .map((o) => ({ id: o.id, name: (o.divisions as unknown as { name: string }).name }));
  const [devices, settings] = await Promise.all([
    db.rpc("list_devices", { p_location_id: locationId }),
    kitchens[0] ? db.rpc("kitchen_settings", { p_division_location_id: kitchens[0].id }) : null,
  ]);

  return (
    <AdminShell context={context}>
      <Devices
        locationId={locationId}
        kitchens={kitchens}
        everyKind={scope.all}
        devices={devicesInScope((devices.data as unknown as DeviceRow[] | null) ?? [], scope)}
        settings={(settings?.data as unknown as KitchenSettings | null) ?? null}
        now={new Date().toISOString()}
        timeZone={location.data?.timezone ?? "UTC"}
        pairUrls={{ kds_display: getAppUrl("admin", "/kds/pair"), pos_terminal: getAppUrl("pos", "/pair") }}
      />
    </AdminShell>
  );
}
