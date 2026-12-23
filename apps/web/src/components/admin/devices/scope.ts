import type { DivisionPermissions } from "@/components/admin/admin-nav";
import type { DeviceRow } from "./types";

/**
 * Which devices a person may manage at one location (ADR-091): every device with
 * `devices.manage` there (location manager, admin), or the Kitchen displays of the Kitchen
 * outlets where they hold `displays.manage` (Kitchen manager, ADR-064). Devices shows
 * only these. The database checks every change again (`private.require_display_manager`).
 */

export interface AccessOutlet {
  readonly location_id: string;
  readonly division_location_id: string | null;
  readonly permissions: readonly string[];
}

export interface DeviceScope {
  /** Tills, and later printers. */
  readonly all: boolean;
  /** The Kitchen outlets whose displays they manage. */
  readonly displayOutlets: ReadonlySet<string>;
}

export function deviceScope(
  access: readonly AccessOutlet[],
  locationId: string,
  kitchenOutletIds: readonly string[],
): DeviceScope {
  const here = access.filter((o) => o.location_id === locationId);
  const all = here.some((o) => o.permissions.includes("devices.manage"));
  return {
    all,
    displayOutlets: new Set(
      kitchenOutletIds.filter(
        (id) => all || here.some((o) => o.division_location_id === id && o.permissions.includes("displays.manage")),
      ),
    ),
  };
}

export function devicesInScope(devices: readonly DeviceRow[], scope: DeviceScope): DeviceRow[] {
  return devices.filter(
    (d) =>
      scope.all ||
      (d.kind === "kds_display" && d.division_location_id !== null && scope.displayOutlets.has(d.division_location_id)),
  );
}

/** Whether the menu lists Devices. A Store manager's `displays.manage` opens nothing: the Store has no kitchen screens. */
export function mayOpenDevices(permissions: DivisionPermissions): boolean {
  return (
    Object.values(permissions).some((p) => p.includes("devices.manage")) ||
    (permissions.kitchen?.includes("displays.manage") ?? false)
  );
}
