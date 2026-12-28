"use server";

import { revalidatePath } from "next/cache";
import { makolaErrorCode } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Devices (M2.6, M2.7; LOCAL_HARDWARE §5). Every call is checked again by the
 * database: devices.manage at the device's location, or displays.manage at a Kitchen
 * display's outlet (ADR-064), with two-step verification.
 */

export interface DeviceActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly code?: string;
  readonly expiresAt?: string;
  /** retrySiteUploads: how many were sent again. */
  readonly retried?: number;
}

function friendly(
  message: string,
  forbidden = "You can't change this device. Kitchen displays need the Kitchen manager or the location manager, signed in with two-step verification.",
): DeviceActionResult {
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
      return { ok: false, error: forbidden };
    case "INVALID_INPUT": {
      const text = message.split(": ").slice(1).join(": ");
      return { ok: false, error: text ? text[0]!.toUpperCase() + text.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/device-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const { context } = await requireWorkspace("admin.location");
  const result = await context.client.rpc(fn as never, args as never);
  revalidatePath("/devices");
  return result as { data: unknown; error: { message: string } | null };
}

function withCode(data: unknown): DeviceActionResult {
  const row = data as { pairing_code?: string; pairing_expires_at?: string } | null;
  return { ok: true, code: row?.pairing_code, expiresAt: row?.pairing_expires_at };
}

/** How a new Kitchen display starts (ADR-059): set in the Add display drawer, changed later under Manage. */
export interface DisplaySetup {
  readonly mode: "interactive" | "display";
  readonly layout: "board" | "list";
  readonly orientation: "auto" | "landscape" | "portrait";
  readonly startFullscreen: boolean;
  readonly kiosk: boolean;
}

export async function addKitchenDisplay(locationId: string, outletId: string, name: string, setup?: DisplaySetup) {
  const { data, error } = await rpc("create_device", {
    p_kind: "kds_display",
    p_location_id: locationId,
    p_division_location_id: outletId,
    p_name: name.trim().slice(0, 60),
  });
  if (error) return friendly(error.message);
  const deviceId = (data as { device_id?: string } | null)?.device_id;
  if (setup && deviceId) {
    // The display exists now; if a setting fails it keeps the defaults and says so.
    const steps = [
      () =>
        rpc("save_kds_screen", {
          p_device_id: deviceId,
          p_allow_complete: false,
          p_show_held_scheduled: true,
          p_sound_on_new: true,
          p_ready_visible_minutes: 10,
          p_mode: setup.mode,
          p_layout: setup.layout === "list" ? "list" : "lanes",
          p_orientation: setup.orientation,
          p_start_fullscreen: setup.startFullscreen,
        }),
      () => (setup.kiosk ? rpc("set_kds_kiosk", { p_device_id: deviceId, p_kiosk: true }) : null),
    ];
    for (const step of steps) {
      const result = await step();
      if (result?.error) {
        return {
          ...withCode(data),
          error: "The display was added, but some of its settings were not saved. Check them under Manage.",
        };
      }
    }
  }
  return withCode(data);
}

/** A POS till (M2.7, ADR-031): bound to the location, not to an outlet; it sells what its cashier may sell. */
export async function addPosTerminal(locationId: string, name: string, opensOn: "order" | "checkout" = "order") {
  const { data, error } = await rpc("create_device", {
    p_kind: "pos_terminal",
    p_location_id: locationId,
    p_division_location_id: null,
    p_name: name.trim().slice(0, 60),
  });
  if (error) return friendly(error.message);
  const deviceId = (data as { device_id?: string } | null)?.device_id;
  if (opensOn === "order" || !deviceId) return withCode(data);
  const side = await setTillSide(deviceId, opensOn);
  // The till exists now, with its code; it opens on Order until this is saved.
  return side.ok ? withCode(data) : { ...withCode(data), error: "The till was added, but it opens on Order." };
}

/** A stock tablet (ADR-156): bound to the location; each employee opens it with their PIN. */
export async function addStockTablet(locationId: string, name: string) {
  const { data, error } = await rpc("create_device", {
    p_kind: "stock_tablet",
    p_location_id: locationId,
    p_division_location_id: null,
    p_name: name.trim().slice(0, 60),
  });
  return error ? friendly(error.message) : withCode(data);
}

/** Which side a till opens on after sign-in (ADR-097). */
export async function setTillSide(deviceId: string, opensOn: "order" | "checkout"): Promise<DeviceActionResult> {
  const { error } = await rpc("set_till_side", { p_device_id: deviceId, p_opens_on: opensOn });
  return error ? friendly(error.message) : { ok: true };
}

export async function newPairingCode(deviceId: string) {
  const { data, error } = await rpc("reissue_pairing_code", { p_device_id: deviceId });
  return error ? friendly(error.message) : withCode(data);
}

export async function renameDevice(deviceId: string, name: string) {
  const { error } = await rpc("rename_device", { p_device_id: deviceId, p_name: name.trim().slice(0, 60) });
  return error ? friendly(error.message) : { ok: true };
}

export async function revokeDevice(deviceId: string, reason: string) {
  const { error } = await rpc("revoke_device", { p_device_id: deviceId, p_reason: reason.trim().slice(0, 300) });
  return error ? friendly(error.message) : { ok: true };
}

export async function rotateDeviceToken(deviceId: string) {
  const { error } = await rpc("request_device_rotation", { p_device_id: deviceId });
  return error ? friendly(error.message) : { ok: true };
}

/** What Admin sets for a Kitchen display (ADR-059); the screen itself only keeps Mute. */
export interface ScreenSettings {
  readonly mode: "interactive" | "display";
  readonly layout: "board" | "list";
  readonly orientation: "auto" | "landscape" | "portrait";
  readonly startFullscreen: boolean;
  readonly allowComplete: boolean;
}

export async function saveScreen(deviceId: string, settings: ScreenSettings) {
  const { error } = await rpc("save_kds_screen", {
    p_device_id: deviceId,
    p_allow_complete: settings.allowComplete,
    // The chime, scheduled orders and ready minutes are the Kitchen's since 0032
    // (Kitchen settings); the screen's own columns are unused.
    p_show_held_scheduled: true,
    p_sound_on_new: true,
    p_ready_visible_minutes: 10,
    p_mode: settings.mode,
    p_layout: settings.layout === "list" ? "list" : "lanes",
    p_orientation: settings.orientation,
    p_start_fullscreen: settings.startFullscreen,
  });
  return error ? friendly(error.message) : { ok: true };
}

export async function deleteDevice(deviceId: string) {
  const { error } = await rpc("delete_device", { p_device_id: deviceId });
  return error ? friendly(error.message) : { ok: true };
}

export async function setKiosk(deviceId: string, kiosk: boolean) {
  const { error } = await rpc("set_kds_kiosk", { p_device_id: deviceId, p_kiosk: kiosk });
  return error ? friendly(error.message) : { ok: true };
}

/** Kitchen settings belong to the Kitchen outlet: settings.edit (the Kitchen manager). */
export interface KitchenSettingsInput {
  readonly warningMinutes: number;
  readonly lateMinutes: number;
  readonly scheduledLeadMinutes: number;
  /** Missed-order alert (ADR-061): null is off. */
  readonly alertMinutes: number | null;
  readonly alertRecipients: readonly string[];
  /** On every screen of the Kitchen (0032). */
  readonly soundOnNew: boolean;
  readonly showUpcoming: boolean;
  readonly readyMinutes: number;
}

export async function saveKitchenSettings(outletId: string, s: KitchenSettingsInput) {
  const whole = [s.warningMinutes, s.lateMinutes, s.scheduledLeadMinutes, s.alertMinutes ?? 0, s.readyMinutes].map(
    (n) => Math.round(n),
  );
  if (whole.some((n) => !Number.isFinite(n))) return { ok: false, error: "Enter whole minutes." };
  const { error } = await rpc("save_kitchen_settings", {
    p_division_location_id: outletId,
    // Auto-accept moved to Admin → Ordering (0049): null keeps the saved values.
    p_auto_accept_online: null as unknown as boolean,
    p_auto_accept_pos: null as unknown as boolean,
    p_warning_minutes: whole[0]!,
    p_late_minutes: whole[1]!,
    p_scheduled_lead_minutes: whole[2]!,
    // The generated types mark nullable SQL arguments as non-null; null turns the alert off.
    p_alert_minutes: (s.alertMinutes === null ? null : whole[3]!) as number,
    p_alert_recipients: s.alertMinutes === null ? [] : [...s.alertRecipients],
    p_sound_on_new: s.soundOnNew,
    p_show_upcoming: s.showUpcoming,
    p_ready_visible_minutes: whole[4]!,
  });
  return error
    ? friendly(error.message, "Changing Kitchen settings needs the settings.edit permission (the Kitchen manager).")
    : { ok: true };
}

/** Kitchen queue: hiding takes a ticket off the screens only; the order is not changed. */
export async function hideTicket(groupId: string) {
  const { error } = await rpc("hide_kds_group", { p_group_id: groupId });
  return error ? friendly(error.message) : { ok: true };
}

export async function restoreTicket(groupId: string) {
  const { error } = await rpc("restore_kds_group", { p_group_id: groupId });
  return error ? friendly(error.message) : { ok: true };
}

/**
 * The location's shop server (Phase L, ADR-133): registered here, it pairs once with the
 * code, copies the location's data, and goes live when a manager says so. Every step needs
 * devices.manage at the location, and registering it the platform admin (owner decision D-5,
 * 0160), checked by the database.
 */
function shopServerError(message: string): DeviceActionResult {
  const text = message.split(": ").slice(1).join(": ");
  const sentence = text ? text[0]!.toUpperCase() + text.slice(1) + "." : "";
  switch (makolaErrorCode(message)) {
    case "IN_USE":
    case "INVALID_INPUT":
      return { ok: false, error: sentence || "Check the details." };
    case "FORBIDDEN":
      if (message.includes("only the admin sets up"))
        return { ok: false, error: "Only the admin sets up a shop server." };
      return {
        ok: false,
        error: "The shop server needs the location manager, signed in with two-step verification.",
      };
    default:
      reportUnexpected("admin/device-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function setUpShopServer(locationId: string, code: string) {
  const { data, error } = await rpc("create_site", { p: { location_id: locationId, code } });
  return error ? shopServerError(error.message) : withCode(data);
}

export async function setShopServerStatus(siteId: string, status: "active" | "suspended") {
  const { error } = await rpc("set_site_status", { p: { site_id: siteId, status } });
  return error ? shopServerError(error.message) : { ok: true };
}

/** Closes what the online system asked a manager to look at (review_flags, ADR-045, ADR-157). */
export async function closeShopFlags(siteId: string, ids: readonly string[]) {
  const { error } = await rpc("resolve_site_flags", { p_site_id: siteId, p_ids: ids.slice(0, 100) });
  return error ? shopServerError(error.message) : { ok: true };
}

/** On a shop server: send the uploads the online system refused again (api.site_retry_uploads). */
export async function retrySiteUploads() {
  const { data, error } = await rpc("site_retry_uploads", {});
  if (error) return shopServerError(error.message);
  return { ok: true, retried: (data as { retried?: number } | null)?.retried ?? 0 };
}
