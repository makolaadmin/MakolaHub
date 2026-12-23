import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { getAppUrl } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import type { DeviceRow } from "@/components/admin/devices/DevicesManager";
import { KitchenDisplays, type KitchenSettings } from "@/components/admin/kitchen-displays/KitchenDisplays";
import { getMyWorkspaces, requireWorkspace } from "@/lib/auth/staff";

interface AccessOutlet {
  readonly location_id: string;
  readonly division_location_id: string | null;
  readonly permissions: string[];
}

export const metadata: Metadata = { title: "Kitchen displays · Makola Admin" };

/**
 * Admin → Kitchen displays (ADR-059, simplified by ADR-063): add, pair and set up
 * the Kitchen's screens, and the Kitchen settings every screen uses. Admin never shows the
 * board: it runs only on a paired screen at admin.…/kds. Uses the Devices
 * permissions (admin.location); Kitchen settings need settings.edit to change.
 */
export default async function KitchenDisplaysPage() {
  const { context, instances } = await requireWorkspace("admin.location");
  // The Store's own staff have no kitchen screens (M5.1). A location manager without a division has both.
  const mine = (await getMyWorkspaces()).map((w) => w.key);
  if (mine.includes("admin.store") && !mine.includes("admin.kitchen")) forbidden();
  const locationId = instances[0]!.location_id!;
  const db = context.client;

  const [devices, access, outlets, location] = await Promise.all([
    db.rpc("list_devices", { p_location_id: locationId }),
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

  const kitchenOutlets = (outlets.data ?? []).map((o) => ({
    id: o.id,
    name: (o.divisions as unknown as { name: string }).name,
  }));
  const settings = kitchenOutlets[0]
    ? await db.rpc("kitchen_settings", { p_division_location_id: kitchenOutlets[0].id })
    : null;

  // devices.manage at the location (location manager), or displays.manage at the
  // Kitchen's outlet (the Kitchen manager, ADR-064). The database checks it again.
  const outletsWithPermissions = ((access.data as { outlets?: AccessOutlet[] } | null)?.outlets ??
    []) as AccessOutlet[];
  const canManage = outletsWithPermissions.some(
    (o) =>
      o.location_id === locationId &&
      (o.permissions.includes("devices.manage") ||
        (o.permissions.includes("displays.manage") && kitchenOutlets.some((k) => k.id === o.division_location_id))),
  );

  return (
    <AdminShell context={context}>
      <KitchenDisplays
        locationId={locationId}
        outlets={kitchenOutlets}
        devices={((devices.data as unknown as DeviceRow[] | null) ?? []).filter((d) => d.kind === "kds_display")}
        settings={(settings?.data as unknown as KitchenSettings | null) ?? null}
        now={new Date().toISOString()}
        canManage={canManage}
        timeZone={location.data?.timezone ?? "UTC"}
        pairUrl={getAppUrl("admin", "/kds/pair")}
      />
    </AdminShell>
  );
}
