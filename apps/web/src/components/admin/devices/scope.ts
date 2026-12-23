import type { DivisionPermissions } from "@/components/admin/admin-nav";
import type { DeviceRow } from "./types";

/**
 * Which devices a person may manage at one location (ADR-091): every device with
 * `devices.manage` there (location manager, admin), or the displays of the outlets where
 * they hold `displays.manage`: a Kitchen manager the Kitchen's (ADR-064), a Store manager
 * the Store's packing displays (ADR-095). Devices shows only these. The database checks every change again (`private.require_display_manager`).
 */

export interface AccessOutlet {
  readonly location_id: string;
  readonly division_location_id: string | null;
  readonly permissions: readonly string[];
}

export interface DeviceScope {
  /** Tills, and later printers. */
  readonly all: boolean;
  /** The outlets (Kitchen or Store) whose displays they manage. */
  readonly displayOutlets: ReadonlySet<string>;
}

export function deviceScope(
  access: readonly AccessOutlet[],
  locationId: string,
  displayOutletIds: readonly string[],
): DeviceScope {
  const here = access.filter((o) => o.location_id === locationId);
  const all = here.some((o) => o.permissions.includes("devices.manage"));
  return {
    all,
    displayOutlets: new Set(
      displayOutletIds.filter(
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

/** Whether the menu lists Devices: any device, or the displays of the Kitchen or the Store (ADR-095). */
export function mayOpenDevices(permissions: DivisionPermissions): boolean {
  return Object.values(permissions).some((p) => p.includes("devices.manage") || p.includes("displays.manage"));
}
