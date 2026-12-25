import type { OrderRow } from "../../../lib/admin/orders";
import { DIVISION_WORDS } from "../../../lib/admin/division";
import { toCsv } from "../../../lib/admin/reports";
import { CHANNEL, STATUS, UNKNOWN, itemSummary } from "./order-status";

/**
 * Orders → Export (ADR-126): the orders the list shows (its day, search and filters), every page.
 * A longer stretch of sales is Reports → Export.
 */
export function ordersCsv(rows: readonly OrderRow[], timeZone: string): string {
  const at = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const words = (value: string) => {
    const text = value.replaceAll("_", " ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const head = [
    "Order",
    "Reference",
    "Placed",
    "Division",
    "Channel",
    "Method",
    "Status",
    "Customer",
    "Items",
    "Total",
    "Paid",
  ];
  const lines = rows.map((r) => [
    r.display_number,
    r.order_ref,
    at.format(new Date(r.placed_at)).replace(", ", " "),
    DIVISION_WORDS[r.division_code].name,
    CHANNEL[r.channel] ?? r.channel,
    words(r.method),
    r.status === "ready" && r.unknown_at ? UNKNOWN.label : STATUS[r.status].label,
    r.contact_name,
    itemSummary(r.items),
    r.total_cents / 100,
    r.payment_status === "paid" ? "Yes" : "No",
  ]);
  return `\uFEFF${toCsv([head, ...lines])}`;
}
