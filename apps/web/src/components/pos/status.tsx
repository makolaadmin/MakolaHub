import { Badge, type BadgeTone } from "@makola/ui";
import type { PaymentStatus, PosOrderGroup } from "@/lib/pos/types";

/** "Kitchen · Preparing", "Store · Handed over" (UI_UX §3.7, FR-P-12). Text, never colour alone. */
export function groupStatus(group: PosOrderGroup): { label: string; tone: BadgeTone } {
  const division = group.division_code === "kitchen" ? "Kitchen" : "Store";
  switch (group.status) {
    case "held":
      return { label: `${division} · Scheduled`, tone: "info" };
    case "pending":
      return { label: `${division} · New`, tone: "warn" };
    case "accepted":
      return { label: `${division} · Accepted`, tone: "info" };
    case "preparing":
      return { label: `${division} · Preparing`, tone: "info" };
    case "ready":
      return { label: `${division} · Ready`, tone: "good" };
    case "out_for_delivery":
      return { label: `${division} · Out for delivery`, tone: "info" };
    case "completed":
      return {
        label: `${division} · ${group.method === "counter_handover" ? "Handed over" : "Picked up"}`,
        tone: "neutral",
      };
    case "cancelled":
      return { label: `${division} · Cancelled`, tone: "bad" };
  }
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
