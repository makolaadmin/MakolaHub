import type { BadgeTone } from "@makola/ui";
import { PAYMENT_LABELS } from "../../../lib/payments";
import { countedSize, unbracketed } from "../../../lib/catalogue/pieces";

/** Order list and detail wording (M2.5, FR-S-03). Pure, so the rules are unit-tested. */

export type Status =
  "held" | "pending" | "accepted" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  held: { label: "Scheduled", tone: "info" },
  pending: { label: "New", tone: "accent" },
  accepted: { label: "Accepted", tone: "neutral" },
  preparing: { label: "Preparing", tone: "warn" },
  ready: { label: "Ready", tone: "good" },
  out_for_delivery: { label: "Out for delivery", tone: "good" },
  completed: { label: "Picked up", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export type Tab = "new" | "scheduled" | "active" | "ready" | "unknown" | "done" | "cancelled" | "all";

export const TABS: ReadonlyArray<{ key: Tab; label: string; statuses: readonly Status[] | null }> = [
  { key: "new", label: "New", statuses: ["pending"] },
  { key: "active", label: "In progress", statuses: ["accepted", "preparing"] },
  { key: "ready", label: "Ready", statuses: ["ready", "out_for_delivery"] },
  // Ready parts nobody marked collected an hour after pickup (ADR-103); the board matches on unknown_at.
  { key: "unknown", label: "Not marked collected", statuses: ["ready"] },
  { key: "scheduled", label: "Scheduled", statuses: ["held"] },
  { key: "done", label: "Picked up", statuses: ["completed"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
  { key: "all", label: "All", statuses: null },
];

/** The badge for a ready part nobody marked collected (ADR-103), in place of Ready. */
export const UNKNOWN: { label: string; tone: BadgeTone } = { label: "Not marked collected", tone: "warn" };

export const CHANNEL: Record<string, string> = { online: "Online", pos: "POS", phone: "Phone" };

/** The one forward step for a group, or null when there is none (FR-S-03). */
export type NextStep = { kind: "release"; label: string } | { kind: "move"; to: Status; label: string };

export function nextStep(status: Status, method: string): NextStep | null {
  switch (status) {
    case "held":
      return { kind: "release", label: "Start now" };
    case "pending":
      return { kind: "move", to: "accepted", label: "Accept" };
    case "accepted":
      return { kind: "move", to: "preparing", label: "Start preparing" };
    case "preparing":
      return { kind: "move", to: "ready", label: "Mark ready" };
    case "ready":
      return method === "delivery"
        ? { kind: "move", to: "out_for_delivery", label: "Out for delivery" }
        : { kind: "move", to: "completed", label: "Picked up" };
    case "out_for_delivery":
      return { kind: "move", to: "completed", label: "Delivered" };
    default:
      return null;
  }
}

/** Cancelling needs orders.cancel before acceptance and orders.cancel.after_accept after it. */
export function canCancel(status: Status, can: { cancel: boolean; cancel_after_accept: boolean }): boolean {
  if (status === "held" || status === "pending") return can.cancel;
  if (status === "accepted" || status === "preparing" || status === "ready" || status === "out_for_delivery") {
    return can.cancel_after_accept;
  }
  return false;
}

/** "Ready" can be undone for 5 minutes (the database enforces the window too). */
export function canUndoReady(status: Status, readyAt: string | null, now = Date.now()): boolean {
  return status === "ready" && readyAt !== null && now - new Date(readyAt).getTime() < 5 * 60_000;
}

/** Items as one short line: "2× Jollof Rice (Large, Beef), 1× Chilled Sobolo". */
export function itemSummary(
  items: ReadonlyArray<{
    name: string;
    quantity: number;
    variant_name: string | null;
    pieces?: number | null;
    modifiers: ReadonlyArray<{ option: string }>;
  }>,
): string {
  return items
    .map((i) => {
      const counted = countedSize(i.quantity, i.variant_name, i.pieces);
      const options = [
        counted ? unbracketed(counted) : i.variant_name && i.variant_name !== "Regular" ? i.variant_name : null,
        ...i.modifiers.map((m) => m.option),
      ]
        .filter(Boolean)
        .join(", ");
      return `${Number(i.quantity)}× ${i.name}${options ? ` (${options})` : ""}`;
    })
    .join(", ");
}

/** One step in an order's history, as `api.outlet_order` returns it. */
export interface HistoryEvent {
  readonly type: string;
  readonly to: string | null;
  readonly note: string | null;
  readonly actor: string;
}

/** Events whose note is already in their text, or says nothing the text does not. */
const QUIET_NOTES = new Set([
  "group_created",
  "details_changed",
  "payment_recorded",
  "payment_received",
  "refund_requested",
  "refund_recorded",
]);

function historyText({ type, to, note }: HistoryEvent, division: string): string {
  switch (type) {
    case "placed":
      return "Order placed";
    case "group_created":
      if (to === "held") return note === "held: awaiting_payment" ? "Waiting for payment" : "Scheduled";
      return to === "completed" ? "Handed over at the counter" : `Sent to the ${division}`;
    case "released":
      return `Released to the ${division}`;
    case "undone":
      return "Ready undone";
    case "item_removed":
      return "Item taken out";
    case "details_changed":
      return note ?? "Details changed";
    case "cutoff_overridden":
      return "Taken after the last-order time";
    case "voided":
      return "Voided";
    case "payment_recorded":
      if (note === "card_online") return "Paid online";
      // EBT SNAP keeps its capitals; the rest are words in a sentence.
      return note && note in PAYMENT_LABELS
        ? `Payment recorded · ${note === "ebt_snap" ? PAYMENT_LABELS[note] : PAYMENT_LABELS[note]!.toLowerCase()}`
        : "Payment recorded";
    case "payment_received":
      return "Paid online · scheduled";
    case "refund_requested":
      return note ? `Refund ${note} queued` : "Refund queued";
    case "refund_recorded":
      return note ? `Refund ${note}` : "Refund";
    case "dispute_opened":
      return "Chargeback opened";
    case "collection_unknown":
      return "Not marked collected";
    case "status_changed":
      if (to) return STATUS[to as Status]?.label ?? to;
  }
  const words = type.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What happened, then who did it and why. `division` is "Kitchen" or "Store". */
export function historyLine(event: HistoryEvent, division: string): { text: string; detail: string } {
  // The database calls every packing or kitchen screen "Kitchen display".
  const who = event.actor === "Kitchen display" ? `${division} display` : event.actor;
  // A voided order has its own line with the reason; its cancelled line does not repeat it.
  const quiet = QUIET_NOTES.has(event.type) || event.note?.startsWith("Voided: ");
  return { text: historyText(event, division), detail: event.note && !quiet ? `${who} · ${event.note}` : who };
}
