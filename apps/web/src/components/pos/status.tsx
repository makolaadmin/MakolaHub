import { Badge, type BadgeTone } from "@makola/ui";
import type { PaymentStatus, PosOrderGroup } from "@/lib/pos/types";

/** Where one division's part of an order is, in a word or two. Text, never colour alone. */
export function groupState(group: PosOrderGroup): { word: string; tone: BadgeTone } {
  switch (group.status) {
    case "held":
      return { word: "Scheduled", tone: "warn" };
    case "pending":
      return { word: "New", tone: "warn" };
    case "accepted":
      return { word: "Accepted", tone: "info" };
    case "preparing":
      return { word: "Preparing", tone: "info" };
    case "ready":
      return { word: "Ready", tone: "good" };
    case "out_for_delivery":
      return { word: "Out for delivery", tone: "info" };
    case "completed":
      return { word: group.method === "counter_handover" ? "Handed over" : "Picked up", tone: "neutral" };
    case "cancelled":
      return { word: "Cancelled", tone: "bad" };
  }
}

/** "Kitchen · Preparing", "Store · Handed over" (UI_UX §3.7, FR-P-12), on the sent card. */
export function groupStatus(group: PosOrderGroup): { label: string; tone: BadgeTone } {
  const { word, tone } = groupState(group);
  const division = group.division_code === "kitchen" ? "Kitchen" : "Store";
  return { label: `${division} · ${word}`, tone: group.status === "held" ? "info" : tone };
}

export function GroupChip({ group }: { group: PosOrderGroup }) {
  const { label, tone } = groupStatus(group);
  return <Badge tone={tone}>{label}</Badge>;
}

export function PaymentPill({ status }: { status: PaymentStatus }) {
  switch (status) {
    case "paid":
      return <Badge tone="good">Paid</Badge>;
    case "voided":
      return <Badge tone="bad">Voided</Badge>;
    case "partially_paid":
      return <Badge tone="warn">Part paid</Badge>;
    case "refunded":
    case "partially_refunded":
      return <Badge tone="neutral">Refunded</Badge>;
    default:
      return <Badge tone="warn">Unpaid · Pay at counter</Badge>;
  }
}

export function timeOf(iso: string, timezone: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });
}
