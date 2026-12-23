import { describe, expect, it } from "vitest";
import { deviceScope, devicesInScope, mayOpenDevices, type AccessOutlet } from "./scope";
import type { DeviceRow } from "./types";

const HERE = "loc-1";
const KITCHEN = "outlet-kitchen";
const STORE = "outlet-store";
const outlet = (id: string, permissions: string[], location = HERE): AccessOutlet => ({
  location_id: location,
  division_location_id: id,
  permissions,
});
const device = (id: string, kind: string, at: string | null) =>
  ({ id, kind, division_location_id: at }) as unknown as DeviceRow;
const DEVICES = [
  device("till", "pos_terminal", null),
  device("grill", "kds_display", KITCHEN),
  device("packing", "kds_display", STORE),
  device("other-kitchen", "kds_display", "outlet-elsewhere"),
];
const seen = (access: AccessOutlet[]) =>
  devicesInScope(DEVICES, deviceScope(access, HERE, [KITCHEN, STORE])).map((d) => d.id);

describe("which devices a person sees (ADR-091)", () => {
  it("shows every device with devices.manage at the location", () => {
    expect(seen([outlet(KITCHEN, ["devices.manage"])])).toEqual(["till", "grill", "packing", "other-kitchen"]);
  });

  it("shows a Kitchen manager their Kitchen's displays, and no tills", () => {
    expect(seen([outlet(KITCHEN, ["devices.view", "displays.manage"])])).toEqual(["grill"]);
  });

  it("shows a Store manager the Store's packing displays only (ADR-095)", () => {
    expect(seen([outlet(STORE, ["devices.view", "displays.manage"])])).toEqual(["packing"]);
  });

  it("shows nothing to a viewer, or for rights at another location", () => {
    expect(seen([outlet(KITCHEN, ["devices.view"])])).toEqual([]);
    expect(seen([outlet(KITCHEN, ["devices.manage"], "loc-2")])).toEqual([]);
  });

  it("lists Devices in the menu for the same people", () => {
    expect(mayOpenDevices({ store: ["devices.manage"] })).toBe(true);
    expect(mayOpenDevices({ kitchen: ["displays.manage"] })).toBe(true);
    // A Store manager manages the Store's packing displays (ADR-095).
    expect(mayOpenDevices({ store: ["devices.view", "displays.manage"] })).toBe(true);
    expect(mayOpenDevices({ kitchen: ["devices.view"] })).toBe(false);
  });
});
