"use server";

import { revalidatePath } from "next/cache";
import type { WorkspaceKey } from "@makola/config";
import { makolaErrorCode, notOwnerMessage } from "@makola/domain";
import { requireWorkspace } from "@/lib/auth/staff";
import { stripeConfig } from "@/lib/payments/stripe";
import { ADMIN_DIVISION_KEYS } from "./division-server";
import { ImageRejected, processPayCode } from "./image";
import { awaitAnswer } from "./shop-request";
import type { DeliveryPayload, OrderingInput, TimeRange } from "./outlet-settings";
import { adminColor, type AdminColor } from "./color";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Opening hours and Ordering (M3.1, ADR-066). The database checks every
 * call again: settings.edit at the outlet, with two-step verification.
 */

export interface SettingsActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

const FORBIDDEN =
  "Only a manager can change this, signed in with two-step verification. Sign out and back in if you just set it up.";

function friendly(message: string): SettingsActionResult {
  const owner = notOwnerMessage(message);
  if (owner) return { ok: false, error: owner };
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
    case "MFA_REQUIRED":
      return { ok: false, error: FORBIDDEN };
    case "NOT_CONFIGURED":
      return {
        ok: false,
        error:
          "The payments job is not set up on the database yet, so unpaid orders could not expire. See the setup guide.",
      };
    case "INVALID_INPUT": {
      const text = message.split(": ").slice(1).join(": ");
      return { ok: false, error: text ? text[0]!.toUpperCase() + text.slice(1) + "." : "Check the details." };
    }
    default:
      reportUnexpected("admin/outlet-settings-actions", message);
      return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function rpc(
  fn: string,
  args: Record<string, unknown>,
  key: WorkspaceKey | readonly WorkspaceKey[] = ADMIN_DIVISION_KEYS,
): Promise<SettingsActionResult> {
  const { context } = await requireWorkspace(key);
  const { error } = await context.client.rpc(fn as never, args as never);
  revalidatePath("/admin", "layout");
  return error ? friendly(error.message) : { ok: true };
}

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const cleanRanges = (ranges: readonly TimeRange[]) =>
  ranges.slice(0, 3).map((r) => ({ opens_at: String(r.opens_at), closes_at: String(r.closes_at) }));

export async function saveOrdering(outletId: string, s: OrderingInput) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("save_outlet_ordering", {
    p_division_location_id: outletId,
    p: {
      online_ordering_enabled: s.onlineOrderingEnabled === true,
      pos_enabled: s.posEnabled === true,
      allow_guest_checkout: s.allowGuestCheckout === true,
      prep_minutes_min: Number(s.prepMinutesMin),
      prep_minutes_max: Number(s.prepMinutesMax),
      last_order_cutoff_minutes: Number(s.lastOrderCutoffMinutes),
      customer_cancel_window_minutes: Number(s.customerCancelWindowMinutes),
      collection_deadline_minutes: Number(s.collectionDeadlineMinutes),
      require_payment_before_handover: s.requirePaymentBeforeHandover === true,
      allowed_pos_methods: [...s.allowedPosMethods].map(String),
    },
  });
}

export async function saveHours(outletId: string, hours: readonly (TimeRange & { weekday: number })[]) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("save_outlet_hours", {
    p_division_location_id: outletId,
    p_hours: hours.slice(0, 21).map((h) => ({ weekday: Number(h.weekday), ...cleanRanges([h])[0] })),
  });
}

export async function saveSpecialDay(
  outletId: string,
  day: { date: string; closed: boolean; hours: readonly TimeRange[]; note: string },
) {
  if (!isId(outletId) || !isDate(day.date)) return { ok: false, error: "Choose a date." };
  return rpc("save_special_day", {
    p_division_location_id: outletId,
    p_date: day.date,
    p_closed: day.closed === true,
    p_hours: day.closed ? [] : cleanRanges(day.hours),
    p_note: String(day.note ?? "").slice(0, 120),
  });
}

export async function deleteSpecialDay(outletId: string, date: string) {
  if (!isId(outletId) || !isDate(date)) return { ok: false, error: "Choose a date." };
  return rpc("delete_special_day", { p_division_location_id: outletId, p_date: date });
}

/** On a shop server the online system makes the pause (ADR-157): it is asked, and its answer awaited. */
async function pauseRpc(
  fn: "pause_online_ordering" | "resume_online_ordering",
  args: Record<string, unknown>,
): Promise<SettingsActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data, error } = await context.client.rpc(fn, args as never);
  if (error) return friendly(error.message);
  const id = (data as { request_id?: string } | null)?.request_id;
  const answer = id ? await awaitAnswer(context.client, id) : null;
  revalidatePath("/admin", "layout");
  if (answer?.state === "refused") return friendly(answer.message);
  if (answer?.state === "waiting") {
    return { ok: false, error: "Sent, but the online system has not answered. It is done once the internet is back." };
  }
  return { ok: true };
}

/** Online orders only; the till keeps selling. `minutes` null = until reopened. */
export async function pauseOnline(outletId: string, minutes: number | null) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return pauseRpc("pause_online_ordering", {
    p_division_location_id: outletId,
    // The generated types mark nullable SQL arguments as non-null; null pauses until reopened.
    p_minutes: (minutes === null ? null : Math.round(minutes)) as number,
  });
}

export async function resumeOnline(outletId: string) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return pauseRpc("resume_online_ordering", { p_division_location_id: outletId });
}

/**
 * Card payment (ADR-074): Pay now at checkout and the time to pay. Turning it on is
 * refused while Stripe is not configured on this server; the database also refuses
 * while the payments job (which expires unpaid orders) is not set up.
 */
export async function saveCardPayments(outletId: string, enabled: boolean, minutes: number) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  if (enabled === true && !stripeConfig().configured) {
    return { ok: false, error: "Stripe is not set up on the server, so card payment cannot be turned on." };
  }
  return rpc("save_card_payments", {
    p_division_location_id: outletId,
    p_enabled: enabled === true,
    p_minutes: Math.round(Number(minutes)),
  });
}

/** EBT SNAP at the till (ADR-109, Store only). The database refuses it while no grocery is marked. */
export async function saveEbtSnap(outletId: string, enabled: boolean) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("save_ebt_snap", { p_division_location_id: outletId, p_enabled: enabled === true });
}

/** Marks every tax-free grocery as one EBT SNAP may pay for; each product's own switch changes it. */
export async function markSnapGroceries(outletId: string) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("mark_snap_groceries", { p_division_location_id: outletId });
}

/** Auto-accept (0049): new online or till orders skip Pending and go straight to Accepted. */
export async function saveAutoAccept(outletId: string, online: boolean, pos: boolean) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("save_auto_accept", { p_division_location_id: outletId, p_online: online === true, p_pos: pos === true });
}

/**
 * Automatic status (ADR-103, Kitchen only): orders are accepted at once, move to Preparing
 * 5 minutes later and to Ready 30 minutes before pickup. The database refuses it elsewhere.
 */
export async function saveAutoProgress(outletId: string, enabled: boolean) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  return rpc("save_auto_progress", { p_division_location_id: outletId, p_enabled: enabled === true });
}

/** "Only registered tills can sell" (R-46): a location setting, so it is in Admin → Settings (ADR-107). */
export async function saveTillRegistration(locationId: string, required: boolean) {
  if (!isId(locationId)) return { ok: false, error: "Check the details." };
  return rpc("save_till_registration", { p_location_id: locationId, p_required: required === true }, "admin.platform");
}

/** Whether a count finished on the stock tablet waits for a manager (ADR-156): the admin only. */
export async function saveStockCountApproval(locationId: string, required: boolean) {
  if (!isId(locationId)) return { ok: false, error: "Check the details." };
  return rpc(
    "save_stock_count_approval",
    { p_location_id: locationId, p_required: required === true },
    "admin.platform",
  );
}

/** The color of Admin for all staff (ADR-118): the admin only. */
export async function saveAdminColor(color: AdminColor) {
  return rpc("save_admin_color", { p_color: adminColor(color) }, "admin.platform");
}

/** The Zelle code on the customer's screen (ADR-111): the admin only. No picture takes it away. */
export async function saveZelleCode(locationId: string, form: FormData | null): Promise<SettingsActionResult> {
  await requireWorkspace("admin.platform");
  if (!isId(locationId)) return { ok: false, error: "Check the details." };
  let image: string | undefined;
  if (form) {
    const file = form.get("code");
    if (!(file instanceof File)) return { ok: false, error: "Choose a picture of the code." };
    try {
      image = (await processPayCode(file)).toString("base64");
    } catch (error) {
      if (error instanceof ImageRejected) return { ok: false, error: error.message };
      throw error;
    }
  }
  return rpc("save_pay_code", { p_location_id: locationId, p_app: "Zelle", p_image: image }, "admin.platform");
}

/** Delivery fees by distance (ADR-070). Saving them never turns delivery on. */
export async function saveDelivery(outletId: string, d: DeliveryPayload) {
  if (!isId(outletId)) return { ok: false, error: "Check the details." };
  const num = (n: unknown) => (n === null ? null : Number(n));
  return rpc("save_delivery_settings", {
    p_division_location_id: outletId,
    p: {
      origin_latitude: num(d.origin_latitude),
      origin_longitude: num(d.origin_longitude),
      tiers: d.tiers.slice(0, 10).map((t) => ({ up_to_miles: Number(t.up_to_miles), fee_cents: Number(t.fee_cents) })),
      minimum_cents: Number(d.minimum_cents),
      free_from_cents: num(d.free_from_cents),
    },
  });
}
