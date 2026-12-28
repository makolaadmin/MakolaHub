import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { getAppUrl, readDeployment } from "@makola/config";
import { AdminShell } from "@/components/admin/AdminShell";
import { Devices } from "@/components/admin/devices/Devices";
import { deviceScope, devicesInScope, type AccessOutlet } from "@/components/admin/devices/scope";
import type { SiteFlag, SiteHealthRow, SiteRow } from "@/components/admin/devices/ShopServer";
import type { DeviceRow, KitchenSettings } from "@/components/admin/devices/types";
import { requireWorkspace } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Devices · Makola Admin" };

/**
 * Admin → Devices (ADR-091): every device of the location on one page, the tills, the
 * Kitchen displays and the Store's packing displays (ADR-095), each manager seeing only what
 * they may manage. Each outlet's display settings, which all its screens use, open from here
 * too (settings.edit to change). Admin never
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
      .eq("is_active", true),
    db.schema("public").from("locations").select("timezone, code").eq("id", locationId).maybeSingle(),
  ]);

  const scope = deviceScope(
    ((access.data as { outlets?: AccessOutlet[] } | null)?.outlets ?? []) as AccessOutlet[],
    locationId,
    (outlets.data ?? []).map((o) => o.id),
  );
  if (!scope.all && scope.displayOutlets.size === 0) forbidden();

  const displayOutlets = (outlets.data ?? [])
    .filter((o) => scope.displayOutlets.has(o.id))
    .map((o) => {
      const division = o.divisions as unknown as { name: string; code: string };
      return { id: o.id, name: division.name, code: division.code };
    })
    // The Kitchen first, then the Store.
    .sort((a, b) => a.code.localeCompare(b.code));
  // The shop server (ADR-133), for those who manage every device: registered and switched live
  // in the online Admin; on the shop server itself, its own sync instead.
  const onSite = readDeployment() === "site";
  const [devices, sites, ...settings] = await Promise.all([
    db.rpc("list_devices", { p_location_id: locationId }),
    !scope.all ? Promise.resolve({ data: null }) : onSite ? db.rpc("site_sync_status") : db.rpc("list_sites"),
    ...displayOutlets.map((o) => db.rpc("kitchen_settings", { p_division_location_id: o.id })),
  ]);

  const site =
    scope.all && !onSite
      ? (((sites.data as unknown as SiteRow[] | null) ?? []).find((x) => x.location_id === locationId) ?? null)
      : null;
  const flags = site?.flags ? await db.rpc("site_flags", { p_site_id: site.id }) : null;
  // The shop server is shown in its own section, not among the tills and screens.
  const listed = (devices.data as unknown as DeviceRow[] | null) ?? [];
  return (
    <AdminShell context={context}>
      <Devices
        locationId={locationId}
        outlets={displayOutlets}
        everyKind={scope.all}
        devices={devicesInScope(
          listed.filter((d) => d.kind !== "site_server"),
          scope,
        )}
        settings={settings
          .map((r) => r.data as unknown as KitchenSettings | null)
          .filter((s): s is KitchenSettings => s !== null)}
        now={new Date().toISOString()}
        timeZone={location.data?.timezone ?? "UTC"}
        pairUrls={{
          kds_display: getAppUrl("admin", "/kds/pair"),
          pos_terminal: getAppUrl("pos", "/pair"),
          stock_tablet: getAppUrl("admin", "/tablet/pair"),
        }}
        siteHealth={onSite && scope.all ? ((sites.data as unknown as SiteHealthRow | null) ?? null) : null}
        shopServer={
          scope.all && !onSite
            ? {
                locationCode: location.data?.code ?? "",
                site,
                flags: (flags?.data as unknown as SiteFlag[] | null) ?? [],
                deviceId: listed.find((d) => d.kind === "site_server" && d.status !== "revoked")?.id ?? null,
                // Only the platform admin registers one (owner decision D-5, 0160); the database decides.
                canSetUp: (
                  (access.data as { platform_permissions?: string[] } | null)?.platform_permissions ?? []
                ).includes("staff.manage"),
              }
            : null
        }
      />
    </AdminShell>
  );
}
