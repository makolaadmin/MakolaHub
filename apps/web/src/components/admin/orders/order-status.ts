import type { BadgeTone } from "@makola/ui";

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

export type Tab = "new" | "scheduled" | "active" | "ready" | "done" | "cancelled" | "all";

export const TABS: ReadonlyArray<{ key: Tab; label: string; statuses: readonly Status[] | null }> = [
  { key: "new", label: "New", statuses: ["pending"] },
  { key: "active", label: "In progress", statuses: ["accepted", "preparing"] },
  { key: "ready", label: "Ready", statuses: ["ready", "out_for_delivery"] },
  { key: "scheduled", label: "Scheduled", statuses: ["held"] },
  { key: "done", label: "Picked up", statuses: ["completed"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
  { key: "all", label: "All", statuses: null },
];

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
    modifiers: ReadonlyArray<{ option: string }>;
  }>,
): string {
  return items
    .map((i) => {
      const options = [
        i.variant_name && i.variant_name !== "Regular" ? i.variant_name : null,
        ...i.modifiers.map((m) => m.option),
      ]
        .filter(Boolean)
        .join(", ");
      return `${Number(i.quantity)}× ${i.name}${options ? ` (${options})` : ""}`;
    })
    .join(", ");
}
