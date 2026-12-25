import { customerKind, type CustomerRow } from "./customers";
import { localToday } from "./order-dates";
import { toCsv } from "./reports";

/**
 * Customers → Export (ADR-126): the customers the list's search and filters find, every page.
 * Order counts are the caller's own outlets', as on the list (ADR-036).
 */
export function customersCsv(rows: readonly CustomerRow[], timeZone: string): string {
  const day = (iso: string | null) => (iso ? localToday(timeZone, new Date(iso)) : null);
  const head = ["Name", "Email", "Phone", "Type", "Orders", "Last order", "Since", "Blocked"];
  const lines = rows.map((c) => [
    c.name,
    c.email,
    c.phone,
    customerKind(c),
    c.orders,
    day(c.last_order_at),
    day(c.created_at),
    c.blocked ? "Yes" : "No",
  ]);
  return `\uFEFF${toCsv([head, ...lines])}`;
}
